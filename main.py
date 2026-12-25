# Сервер GymLog на FastAPI
# Запуск: uvicorn main:app --reload

import json
import os
import random
import re
import secrets
import sqlite3
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from typing import Optional

import bcrypt
from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.middleware.sessions import SessionMiddleware

from database import DB_PATH, create_database, get_connection

app = FastAPI(title="GymLog")

# при запуске создаём таблицы и заполняем упражнения
create_database()


# ключ, которым подписывается cookie с сессией.
# Обычно он задаётся переменной окружения SECRET_KEY (на Render и в .env).
# Если её нет, ключ создаётся один раз и сохраняется в файл рядом с базой,
# иначе после каждого перезапуска сервера вход бы слетал
def load_secret_key():
    key = os.environ.get("SECRET_KEY")
    if key:
        return key

    path = os.path.join(os.path.dirname(os.path.abspath(DB_PATH)), "secret_key.txt")
    if os.path.exists(path):
        with open(path) as f:
            key = f.read().strip()
        if key:
            return key

    key = secrets.token_hex(32)
    with open(path, "w") as f:
        f.write(key)
    return key


app.add_middleware(SessionMiddleware, secret_key=load_secret_key())


# без этого Safari иногда показывает старые страницы из кэша
# no-cache: браузер каждый раз спрашивает сервер, не поменялась ли страница (если нет, приходит 304)
@app.middleware("http")
async def no_old_pages(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-cache"
    return response


# ---------- данные, которые приходят от браузера ----------

class RegisterData(BaseModel):
    name: str
    email: str
    password: str


class LoginData(BaseModel):
    email: str
    password: str


class RecordData(BaseModel):
    exercise_id: int
    date: str
    sets: int
    reps: Optional[int] = None      # повторы в подходе
    seconds: Optional[int] = None   # или секунды в подходе (для планки)
    weight: Optional[float] = None


class ProfileData(BaseModel):
    name: str
    age: Optional[int] = None
    height: Optional[int] = None
    weight: Optional[float] = None


class StrengthData(BaseModel):
    exercise_id: int
    date: str
    weight: float = 0
    reps: Optional[int] = None      # повторы
    seconds: Optional[int] = None   # или время в секундах (для планки)


class FeedbackData(BaseModel):
    name: str
    email: str
    message: str


class FoodLogData(BaseModel):
    date: str
    product: str
    grams: float
    # КБЖУ на 100 г, в базе Open Food Facts какого-то значения может не быть
    kcal: Optional[float] = None
    protein: Optional[float] = None
    fat: Optional[float] = None
    carbs: Optional[float] = None


# почта только латиницей: буквы, цифры, точка, дефис и т.п., потом @ и домен
EMAIL_PATTERN = r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"


def check_email(email):
    # xn-- значит, что домен был русскими буквами (браузер переводит его в такой вид)
    if re.fullmatch(EMAIL_PATTERN, email) is None or "xn--" in email:
        raise HTTPException(status_code=400, detail="Почту нужно вводить латиницей, например ivan@mail.ru")


# «сегодня» у пользователя. Сервер может стоять в другом часовом поясе,
# поэтому браузер присылает заголовок X-Timezone-Offset – смещение в минутах,
# как его считает getTimezoneOffset() в JavaScript (для Москвы -180)
def user_today(request: Request):
    try:
        offset = int(request.headers.get("X-Timezone-Offset", "0"))
    except ValueError:
        offset = 0
    # часовые пояса бывают от UTC-12 до UTC+14
    offset = max(-14 * 60, min(12 * 60, offset))
    return (datetime.now(timezone.utc) - timedelta(minutes=offset)).date()


def parse_date(text):
    try:
        return date.fromisoformat(text)
    except ValueError:
        raise HTTPException(status_code=400, detail="Неправильная дата")


# дата записи: правильная и не позже сегодняшней
def check_date(text, request):
    if parse_date(text) > user_today(request):
        raise HTTPException(status_code=400, detail="Дата не может быть позже сегодняшней")


# как считается упражнение: "reps" - повторами, "time" - временем (планка)
def get_measure(exercise_id):
    conn = get_connection()
    exercise = conn.execute("SELECT measure FROM exercises WHERE id = ?", (exercise_id,)).fetchone()
    conn.close()

    if exercise is None:
        raise HTTPException(status_code=400, detail="Такого упражнения нет")
    return exercise["measure"]


# возвращает пользователя, который сейчас вошёл, или ошибку 401
def get_current_user(request: Request):
    user_id = request.session.get("user_id")
    if user_id is None:
        raise HTTPException(status_code=401, detail="Нужно войти в аккаунт")

    conn = get_connection()
    user = conn.execute("SELECT id, name, email FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()

    if user is None:
        request.session.clear()
        raise HTTPException(status_code=401, detail="Нужно войти в аккаунт")
    return user


# ---------- упражнения ----------

@app.get("/api/exercises")
def get_exercises():
    conn = get_connection()
    rows = conn.execute("SELECT * FROM exercises ORDER BY id").fetchall()
    conn.close()
    return [dict(row) for row in rows]


@app.get("/api/exercises/{exercise_id}")
def get_exercise(exercise_id: int):
    conn = get_connection()
    row = conn.execute("SELECT * FROM exercises WHERE id = ?", (exercise_id,)).fetchone()
    conn.close()

    if row is None:
        raise HTTPException(status_code=404, detail="Упражнение не найдено")
    return dict(row)


# ---------- регистрация и вход ----------

@app.post("/api/register")
def register(data: RegisterData, request: Request):
    # пробелы по краям не считаем, поэтому пароль из одних пробелов не пройдёт
    name = data.name.strip()
    email = data.email.strip().lower()
    password = data.password.strip()

    if len(name) < 2 or len(name) > 50:
        raise HTTPException(status_code=400, detail="Имя должно быть от 2 до 50 символов")
    if len(email) > 100:
        raise HTTPException(status_code=400, detail="Слишком длинная почта")
    check_email(email)
    if len(password) < 6 or len(password) > 50:
        raise HTTPException(status_code=400, detail="Пароль должен быть от 6 до 50 символов, пробелы по краям не считаются")

    # пароль храним только в виде хеша
    password_hash = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

    conn = get_connection()
    try:
        cursor = conn.execute(
            "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
            (name, email, password_hash),
        )
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Пользователь с такой почтой уже есть")
    conn.close()

    # после регистрации сразу входим
    request.session["user_id"] = cursor.lastrowid
    return {"name": name}


@app.post("/api/login")
def login(data: LoginData, request: Request):
    email = data.email.strip().lower()
    check_email(email)

    conn = get_connection()
    user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    conn.close()

    if user is None:
        raise HTTPException(status_code=401, detail="Неверная почта или пароль")

    # при регистрации пробелы по краям обрезались, значит и здесь их убираем
    password = data.password.strip()
    password_ok = bcrypt.checkpw(password.encode("utf-8"), user["password_hash"].encode("utf-8"))
    if not password_ok:
        raise HTTPException(status_code=401, detail="Неверная почта или пароль")

    request.session["user_id"] = user["id"]
    return {"name": user["name"]}


@app.post("/api/logout")
def logout(request: Request):
    request.session.clear()
    return {"ok": True}


# вошёл ли пользователь (нужно, чтобы в меню показывать «Профиль» вместо «Вход»)
@app.get("/api/me")
def get_me(request: Request):
    user_id = request.session.get("user_id")
    if user_id is None:
        return {"logged_in": False}

    conn = get_connection()
    user = conn.execute("SELECT name FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()

    if user is None:
        return {"logged_in": False}
    return {"logged_in": True, "name": user["name"]}


# ---------- профиль: имя, возраст, рост, вес ----------

@app.get("/api/profile")
def get_profile(request: Request):
    user = get_current_user(request)

    conn = get_connection()
    profile = conn.execute("SELECT age, height, weight FROM profiles WHERE user_id = ?", (user["id"],)).fetchone()
    conn.close()

    result = {"name": user["name"], "email": user["email"], "age": None, "height": None, "weight": None}
    if profile is not None:
        result["age"] = profile["age"]
        result["height"] = profile["height"]
        result["weight"] = profile["weight"]
    return result


@app.post("/api/profile")
def save_profile(data: ProfileData, request: Request):
    user = get_current_user(request)
    name = data.name.strip()

    if len(name) < 2 or len(name) > 50:
        raise HTTPException(status_code=400, detail="Имя должно быть от 2 до 50 символов")
    if data.age is not None and (data.age < 10 or data.age > 100):
        raise HTTPException(status_code=400, detail="Возраст должен быть от 10 до 100 лет")
    if data.height is not None and (data.height < 100 or data.height > 250):
        raise HTTPException(status_code=400, detail="Рост должен быть от 100 до 250 см")
    if data.weight is not None and (data.weight < 30 or data.weight > 300):
        raise HTTPException(status_code=400, detail="Вес должен быть от 30 до 300 кг")

    conn = get_connection()
    conn.execute("UPDATE users SET name = ? WHERE id = ?", (name, user["id"]))

    found = conn.execute("SELECT user_id FROM profiles WHERE user_id = ?", (user["id"],)).fetchone()
    if found is None:
        conn.execute("INSERT INTO profiles (user_id, age, height, weight) VALUES (?, ?, ?, ?)",
                     (user["id"], data.age, data.height, data.weight))
    else:
        conn.execute("UPDATE profiles SET age = ?, height = ?, weight = ? WHERE user_id = ?",
                     (data.age, data.height, data.weight, user["id"]))
    conn.commit()
    conn.close()
    return {"ok": True}


# ---------- силовые показатели (только свои) ----------

@app.get("/api/strength")
def get_strength(request: Request):
    user = get_current_user(request)

    conn = get_connection()
    rows = conn.execute("""
        SELECT strength.id, strength.exercise_id, strength.date, strength.weight, strength.reps,
               strength.seconds, exercises.name AS exercise, exercises.measure
        FROM strength
        JOIN exercises ON exercises.id = strength.exercise_id
        WHERE strength.user_id = ?
        ORDER BY exercises.name, strength.date, strength.id
    """, (user["id"],)).fetchall()
    conn.close()
    return [dict(row) for row in rows]


@app.post("/api/strength")
def add_strength(data: StrengthData, request: Request):
    user = get_current_user(request)

    check_date(data.date, request)
    measure = get_measure(data.exercise_id)

    if measure == "time":
        # планка: записываем только время, вес и повторы не нужны
        if data.seconds is None or data.seconds < 5 or data.seconds > 3600:
            raise HTTPException(status_code=400, detail="Время должно быть от 5 секунд до 60 минут")
        weight = 0
        reps = 0
        seconds = data.seconds
    else:
        if data.weight < 0 or data.weight > 500:
            raise HTTPException(status_code=400, detail="Вес должен быть от 0 до 500 кг")
        if data.reps is None or data.reps < 1 or data.reps > 100:
            raise HTTPException(status_code=400, detail="Повторов должно быть от 1 до 100")
        weight = data.weight
        reps = data.reps
        seconds = None

    conn = get_connection()
    cursor = conn.execute(
        "INSERT INTO strength (user_id, exercise_id, date, weight, reps, seconds) VALUES (?, ?, ?, ?, ?, ?)",
        (user["id"], data.exercise_id, data.date, weight, reps, seconds),
    )
    conn.commit()
    conn.close()
    return {"id": cursor.lastrowid}


@app.delete("/api/strength/{strength_id}")
def delete_strength(strength_id: int, request: Request):
    user = get_current_user(request)

    # удаляем только свою запись
    conn = get_connection()
    cursor = conn.execute("DELETE FROM strength WHERE id = ? AND user_id = ?", (strength_id, user["id"]))
    conn.commit()
    conn.close()

    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Запись не найдена")
    return {"ok": True}


# ---------- записи дневника (только свои) ----------

# отбор: по упражнению и по датам «с» и «по», всё можно не указывать
@app.get("/api/records")
def get_records(request: Request, exercise_id: Optional[int] = None,
                date_from: Optional[str] = None, date_to: Optional[str] = None):
    user = get_current_user(request)

    sql = """
        SELECT records.id, records.exercise_id, records.date, records.sets, records.reps,
               records.weight, records.seconds, exercises.name AS exercise, exercises.measure
        FROM records
        JOIN exercises ON exercises.id = records.exercise_id
        WHERE records.user_id = ?
    """
    params = [user["id"]]

    if exercise_id is not None:
        sql += " AND records.exercise_id = ?"
        params.append(exercise_id)
    if date_from:
        parse_date(date_from)
        sql += " AND records.date >= ?"
        params.append(date_from)
    if date_to:
        parse_date(date_to)
        sql += " AND records.date <= ?"
        params.append(date_to)
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=400, detail="Начальная дата позже конечной")

    sql += " ORDER BY records.date DESC, records.id DESC"

    conn = get_connection()
    rows = conn.execute(sql, params).fetchall()
    conn.close()
    return [dict(row) for row in rows]


# проверяет запись и возвращает, что сохранить: (повторы, секунды, вес)
# проверяем ещё раз на сервере, потому что проверку в браузере можно обойти
def check_record(data, request):
    check_date(data.date, request)
    if data.sets < 1 or data.sets > 10:
        raise HTTPException(status_code=400, detail="Подходов должно быть от 1 до 10")

    measure = get_measure(data.exercise_id)
    if measure == "time":
        # планка: только секунды в каждом подходе, повторов и веса нет
        if data.seconds is None or data.seconds < 5 or data.seconds > 600:
            raise HTTPException(status_code=400, detail="Время подхода должно быть от 5 до 600 секунд")
        return 0, data.seconds, None

    if data.reps is None or data.reps < 1 or data.reps > 50:
        raise HTTPException(status_code=400, detail="Повторов должно быть от 1 до 50")
    if data.weight is not None and (data.weight < 0 or data.weight > 500):
        raise HTTPException(status_code=400, detail="Вес должен быть от 0 до 500 кг")
    return data.reps, None, data.weight


@app.post("/api/records")
def add_record(data: RecordData, request: Request):
    user = get_current_user(request)
    reps, seconds, weight = check_record(data, request)

    conn = get_connection()
    cursor = conn.execute(
        "INSERT INTO records (user_id, exercise_id, date, sets, reps, weight, seconds) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (user["id"], data.exercise_id, data.date, data.sets, reps, weight, seconds),
    )
    conn.commit()
    conn.close()
    return {"id": cursor.lastrowid}


@app.put("/api/records/{record_id}")
def update_record(record_id: int, data: RecordData, request: Request):
    user = get_current_user(request)
    reps, seconds, weight = check_record(data, request)

    # меняем только свою запись
    conn = get_connection()
    cursor = conn.execute("""
        UPDATE records SET exercise_id = ?, date = ?, sets = ?, reps = ?, weight = ?, seconds = ?
        WHERE id = ? AND user_id = ?
    """, (data.exercise_id, data.date, data.sets, reps, weight, seconds, record_id, user["id"]))
    conn.commit()
    conn.close()

    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Запись не найдена")
    return {"ok": True}


@app.delete("/api/records/{record_id}")
def delete_record(record_id: int, request: Request):
    user = get_current_user(request)

    # удаляем только свою запись
    conn = get_connection()
    cursor = conn.execute("DELETE FROM records WHERE id = ? AND user_id = ?", (record_id, user["id"]))
    conn.commit()
    conn.close()

    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Запись не найдена")
    return {"ok": True}


# ---------- подбор тренировки ----------

MUSCLE_NAMES = {
    "fullbody": "Full body (всё тело)",
    "legs": "Ноги",
    "chest": "Грудь",
    "back": "Спина",
    "shoulders": "Плечи",
    "arms": "Руки",
    "core": "Пресс",
}

# время тренировки -> (сколько упражнений, сколько подходов в каждом)
PLANS = {
    30: (3, 3),
    45: (4, 3),
    60: (5, 4),
    90: (7, 4),
}

# группы мышц для тренировки на всё тело: крупные и мелкие
BIG_MUSCLES = ["legs", "chest", "back"]
SMALL_MUSCLES = ["shoulders", "arms", "core"]
MUSCLE_ORDER = BIG_MUSCLES + SMALL_MUSCLES


def rest_time(level):
    if level == 3:
        return "2–3 мин"
    if level == 2:
        return "1,5–2 мин"
    return "1 мин"


def exercise_word(n):
    # 1 упражнение, 2 упражнения, 5 упражнений
    if n % 10 == 1 and n % 100 != 11:
        return "упражнение"
    if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14):
        return "упражнения"
    return "упражнений"


def reps_text(recommendation):
    # из «3–4 подхода по 8–10 повторений» берём «8–10 повторений»
    match = re.search(r"по (.+)$", recommendation)
    if match:
        return match.group(1)
    return recommendation


@app.get("/api/workout")
def make_workout(type: str = "fullbody", minutes: int = 45):
    if type not in MUSCLE_NAMES:
        raise HTTPException(status_code=400, detail="Неизвестный тип тренировки")
    if minutes not in PLANS:
        raise HTTPException(status_code=400, detail="Время тренировки: 30, 45, 60 или 90 минут")

    count, sets = PLANS[minutes]

    conn = get_connection()
    rows = [dict(row) for row in conn.execute("SELECT * FROM exercises").fetchall()]
    conn.close()

    note = ""
    chosen = []
    if type == "fullbody":
        # группы берём случайно, по очереди крупную и мелкую, чтобы даже за 30 минут
        # проработать разные части тела, а не только ноги, грудь и спину
        big = random.sample(BIG_MUSCLES, len(BIG_MUSCLES))
        small = random.sample(SMALL_MUSCLES, len(SMALL_MUSCLES))
        groups = []
        while len(groups) < count and (big or small):
            if big:
                groups.append(big.pop())
            if small and len(groups) < count:
                groups.append(small.pop())
        # на 90 минут упражнений больше, чем групп: добавляем ещё одну крупную группу
        while len(groups) < count:
            groups.append(random.choice(BIG_MUSCLES))
        # в тренировке идём от крупных групп к мелким: ноги, грудь, спина, плечи, руки, пресс
        groups.sort(key=MUSCLE_ORDER.index)

        for muscle in groups:
            variants = [ex for ex in rows if ex["muscle"] == muscle and ex not in chosen]
            chosen.append(random.choice(variants))
    else:
        variants = [ex for ex in rows if ex["muscle"] == type]
        if len(variants) < count:
            # упражнений меньше, чем нужно, поэтому делаем больше подходов
            sets = min(5, round(count * sets / len(variants)))
            count = len(variants)
            note = "Для этой группы мышц в каталоге всего " + str(count) + " " + exercise_word(count) + ", поэтому подходов больше."
        chosen = random.sample(variants, count)
        # сначала тяжёлые упражнения, потом лёгкие
        chosen.sort(key=lambda ex: ex["level"], reverse=True)

    exercises = []
    for ex in chosen:
        exercises.append({
            "id": ex["id"],
            "name": ex["name"],
            "muscle_name": ex["muscle_name"],
            "image": ex["image"],
            "image_alt": ex["image_alt"],
            "sets": sets,
            "reps": reps_text(ex["recommendation"]),
            "rest": rest_time(ex["level"]),
        })

    # примерно 2,5 минуты на подход вместе с отдыхом + 10 минут разминка и заминка
    total = round((len(exercises) * sets * 2.5 + 10) / 5) * 5

    return {
        "type": MUSCLE_NAMES[type],
        "minutes": minutes,
        "total": total,
        "note": note,
        "exercises": exercises,
    }


# ---------- обратная связь ----------

@app.post("/api/feedback")
def send_feedback(data: FeedbackData):
    name = data.name.strip()
    email = data.email.strip().lower()
    message = data.message.strip()

    if len(name) < 2 or len(name) > 50:
        raise HTTPException(status_code=400, detail="Имя должно быть от 2 до 50 символов")
    if len(email) > 100:
        raise HTTPException(status_code=400, detail="Слишком длинная почта")
    check_email(email)
    if len(message) < 10 or len(message) > 1000:
        raise HTTPException(status_code=400, detail="Сообщение должно быть от 10 до 1000 символов")

    conn = get_connection()
    conn.execute(
        "INSERT INTO feedback (name, email, message, created_at) VALUES (?, ?, ?, ?)",
        (name, email, message, datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")),
    )
    conn.commit()
    conn.close()
    return {"ok": True}


# ---------- дневник питания (только свой) ----------

# значение на порцию: на 100 г умножаем на граммы и делим на 100
def portion(value, grams):
    if value is None:
        return None
    return round(value * grams / 100, 1)


@app.get("/api/food-log")
def get_food_log(request: Request, day: Optional[str] = None):
    user = get_current_user(request)
    # день можно не указывать, тогда берём сегодняшний
    if day is None:
        day = str(user_today(request))
    parse_date(day)

    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM food_log WHERE user_id = ? AND date = ? ORDER BY id",
        (user["id"], day),
    ).fetchall()
    conn.close()

    items = []
    total = {"kcal": 0, "protein": 0, "fat": 0, "carbs": 0}
    for row in rows:
        item = {"id": row["id"], "product": row["product"], "grams": row["grams"]}
        for key in total:
            item[key] = portion(row[key], row["grams"])
            if item[key] is not None:
                total[key] += item[key]
        items.append(item)

    for key in total:
        total[key] = round(total[key], 1)
    return {"date": day, "items": items, "total": total}


@app.post("/api/food-log")
def add_food_log(data: FoodLogData, request: Request):
    user = get_current_user(request)
    check_date(data.date, request)

    product = data.product.strip()
    if len(product) < 1 or len(product) > 100:
        raise HTTPException(status_code=400, detail="Название продукта должно быть от 1 до 100 символов")
    if data.grams < 1 or data.grams > 2000:
        raise HTTPException(status_code=400, detail="Порция должна быть от 1 до 2000 г")
    if data.kcal is not None and (data.kcal < 0 or data.kcal > 900):
        raise HTTPException(status_code=400, detail="Калорий на 100 г должно быть от 0 до 900")
    for value in (data.protein, data.fat, data.carbs):
        if value is not None and (value < 0 or value > 100):
            raise HTTPException(status_code=400, detail="Белков, жиров и углеводов на 100 г должно быть от 0 до 100 г")

    conn = get_connection()
    cursor = conn.execute(
        "INSERT INTO food_log (user_id, date, product, grams, kcal, protein, fat, carbs) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (user["id"], data.date, product, data.grams, data.kcal, data.protein, data.fat, data.carbs),
    )
    conn.commit()
    conn.close()
    return {"id": cursor.lastrowid}


@app.delete("/api/food-log/{item_id}")
def delete_food_log(item_id: int, request: Request):
    user = get_current_user(request)

    conn = get_connection()
    cursor = conn.execute("DELETE FROM food_log WHERE id = ? AND user_id = ?", (item_id, user["id"]))
    conn.commit()
    conn.close()

    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Запись не найдена")
    return {"ok": True}


# ---------- КБЖУ: запасной путь через наш сервер ----------
# браузер сначала сам обращается к Open Food Facts,
# а если не получилось - спрашивает наш сервер, и сервер делает тот же запрос

FOOD_CACHE = {}   # уже найденные продукты, чтобы не спрашивать одно и то же


@app.get("/api/food")
def search_food(q: str):
    query = q.strip()
    if len(query) < 2 or len(query) > 50:
        raise HTTPException(status_code=400, detail="Введите название продукта (от 2 до 50 символов)")

    key = query.lower()
    if key in FOOD_CACHE:
        return {"products": FOOD_CACHE[key]}

    params = urllib.parse.urlencode({
        "search_terms": query,
        "search_simple": 1,
        "action": "process",
        "json": 1,
        "page_size": 20,
        "fields": "product_name,product_name_ru,brands,nutriments",
    })
    url = "https://world.openfoodfacts.org/cgi/search.pl?" + params
    # Open Food Facts просит указывать, кто делает запрос
    req = urllib.request.Request(url, headers={"User-Agent": "GymLog/1.0 (student project)"})

    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            data = json.load(response)
    except Exception:
        raise HTTPException(status_code=502, detail="Сервис Open Food Facts сейчас не отвечает")

    products = data.get("products", [])
    FOOD_CACHE[key] = products
    return {"products": products}


# ---------- страницы сайта ----------
# всё, что не начинается с /api, отдаётся из папки site (index.html, css, js, картинки)
SITE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "site")
app.mount("/", StaticFiles(directory=SITE_DIR, html=True), name="site")
