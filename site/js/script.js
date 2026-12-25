// скрипты для сайта GymLog

// показывает текст ошибки под полем (если текст пустой - ошибка пропадает)
// и подсвечивает само поле красной рамкой
function showError(id, text) {
    const error = document.querySelector('#' + id + '-error');
    error.textContent = text;

    const input = document.querySelector('#' + id);
    if (text === '') {
        input.classList.remove('has-error');
    } else {
        input.classList.add('has-error');
    }
}

// проверка почты: только латиница (английская раскладка)
// возвращает текст ошибки или пустую строку, если всё хорошо
function checkEmail(email) {
    if (email === '') {
        return 'Введите почту';
    }
    // русский домен (например, почта.рф) браузер сам превращает в xn--...,
    // поэтому такую почту тоже считаем введённой не латиницей
    if (/[а-яё]/i.test(email) || email.toLowerCase().includes('xn--')) {
        return 'Почту нужно вводить латиницей (английская раскладка)';
    }
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
        return 'Почта введена неправильно, пример: ivan@mail.ru';
    }
    return '';
}

// отправляет данные на сервер в формате JSON (по умолчанию методом POST)
// X-Timezone-Offset – часовой пояс пользователя, по нему сервер понимает, какое у него «сегодня»
async function sendData(url, data, method) {
    const response = await fetch(url, {
        method: method || 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Timezone-Offset': String(new Date().getTimezoneOffset())
        },
        body: JSON.stringify(data)
    });
    return response;
}

// достаёт текст ошибки из ответа сервера
async function getErrorText(response) {
    const result = await response.json();
    if (typeof result.detail === 'string') {
        return result.detail;
    }
    return 'Проверьте введённые данные';
}

// дата приходит как 2026-11-12, делаем 12.11.2026
function niceDate(text) {
    const parts = text.split('-');
    return parts[2] + '.' + parts[1] + '.' + parts[0];
}

// вес с запятой: 62.5 -> «62,5»
function kg(value) {
    return String(value).replace('.', ',');
}

// время: 45 -> «45 с», 90 -> «1 мин 30 с», 120 -> «2 мин»
function timeText(seconds) {
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    if (minutes === 0) {
        return rest + '\u00a0с';
    }
    if (rest === 0) {
        return minutes + '\u00a0мин';
    }
    return minutes + '\u00a0мин ' + rest + '\u00a0с';
}

// дата в виде 2026-11-12 по местному времени
// (toISOString не подходит: он считает по UTC, и ночью дата съезжает на сутки)
function dateText(d) {
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + month + '-' + day;
}

// сегодняшняя дата (для полей с датой)
function todayText() {
    return dateText(new Date());
}

// дата n дней назад
function daysAgoText(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return dateText(d);
}

// проверка поля с датой: заполнено и не позже сегодняшнего дня
function checkDate(id) {
    const value = document.querySelector('#' + id).value;
    if (value === '') {
        showError(id, 'Выберите дату');
        return false;
    }
    if (value > todayText()) {
        showError(id, 'Дата не может быть позже сегодняшней');
        return false;
    }
    showError(id, '');
    return true;
}

// 1 день, 2 дня, 5 дней
function plural(n, one, few, many) {
    const n10 = n % 10;
    const n100 = n % 100;
    if (n10 === 1 && n100 !== 11) {
        return one;
    }
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) {
        return few;
    }
    return many;
}

const LEVELS = ['', 'новичок', 'средний', 'опытный'];

// создаёт карточку упражнения для списка
function createCard(exercise) {
    const li = document.createElement('li');
    li.dataset.muscle = exercise.muscle;
    li.dataset.level = exercise.level;

    const article = document.createElement('article');
    article.className = 'card';

    const img = document.createElement('img');
    img.src = 'img/exercises/' + exercise.image;
    img.alt = exercise.image_alt;
    img.width = 400;
    img.height = 300;
    img.loading = 'lazy';

    const body = document.createElement('div');
    body.className = 'card-body';

    const title = document.createElement('h3');
    const link = document.createElement('a');
    link.href = 'exercise.html?id=' + exercise.id;
    link.textContent = exercise.name;
    title.append(link);

    const text = document.createElement('p');
    text.textContent = exercise.description;

    const muscle = document.createElement('span');
    muscle.className = 'badge';
    muscle.textContent = exercise.muscle_name;

    const level = document.createElement('span');
    level.className = 'badge';
    level.textContent = LEVELS[exercise.level];

    body.append(title, text, muscle, level);
    article.append(img, body);
    li.append(article);
    return li;
}

// загружает все упражнения с сервера
async function loadExercises() {
    const response = await fetch('/api/exercises');
    if (!response.ok) {
        throw new Error('Ошибка сервера: ' + response.status);
    }
    return await response.json();
}

// заполняет выпадающий список упражнениями
// (список можно передать готовым, чтобы не загружать его второй раз)
async function fillExerciseSelect(select, exercises) {
    if (!exercises) {
        exercises = await loadExercises();
    }
    exercises.sort(function (a, b) {
        return a.name.localeCompare(b.name);
    });
    for (const exercise of exercises) {
        const option = document.createElement('option');
        option.value = exercise.id;
        option.textContent = exercise.name;
        option.dataset.measure = exercise.measure;   // reps или time (планка)
        select.append(option);
    }
}

// выбрано ли в списке упражнение на время (планка)
function isTimeExercise(select) {
    const option = select.options[select.selectedIndex];
    return option.dataset.measure === 'time';
}


// ===== меню: «Профиль» вместо «Вход», если пользователь вошёл =====
// пока не знаем, вошёл ли пользователь, пункт скрыт (см. style.css), иначе мелькает «Вход»
// ответ сервера запоминаем в localStorage, чтобы в следующий раз показать пункт сразу

const navLogin = document.querySelector('#nav-login');

function setMenu(loggedIn) {
    if (loggedIn) {
        navLogin.textContent = 'Профиль';
        navLogin.href = 'profile.html';
    } else {
        navLogin.textContent = 'Вход';
        navLogin.href = 'login.html';
    }
    navLogin.classList.add('is-ready');
}

// запоминает, вошёл ли пользователь
// try нужен, потому что в приватном режиме localStorage может не работать
function rememberLogin(loggedIn) {
    try {
        localStorage.setItem('gymlog-logged-in', loggedIn ? 'yes' : 'no');
    } catch (error) {
        console.log(error);
    }
}

function savedLogin() {
    try {
        return localStorage.getItem('gymlog-logged-in');
    } catch (error) {
        return null;
    }
}

async function updateMenu() {
    // сразу показываем то, что запомнили в прошлый раз
    const saved = savedLogin();
    if (saved !== null) {
        setMenu(saved === 'yes');
    }

    // потом уточняем у сервера
    try {
        const response = await fetch('/api/me');
        const me = await response.json();
        setMenu(me.logged_in);
        rememberLogin(me.logged_in);
    } catch (error) {
        console.log(error);
        setMenu(saved === 'yes');
    }
}

updateMenu();


// ===== форма обратной связи =====
// сообщение сохраняется на сервере, и только после ответа сервера пишем «отправлено»

const feedbackForm = document.querySelector('#feedback-form');

if (feedbackForm) {
    feedbackForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        const name = document.querySelector('#name').value.trim();
        const email = document.querySelector('#email').value.trim();
        const message = document.querySelector('#message').value.trim();
        const result = document.querySelector('#feedback-result');
        let ok = true;

        if (name.length < 2 || name.length > 50) {
            showError('name', 'Имя должно быть от 2 до 50 символов');
            ok = false;
        } else {
            showError('name', '');
        }

        const emailError = checkEmail(email);
        showError('email', emailError);
        if (emailError !== '') {
            ok = false;
        }

        if (message.length < 10 || message.length > 1000) {
            showError('message', 'Сообщение должно быть от 10 до 1000 символов');
            ok = false;
        } else {
            showError('message', '');
        }

        result.textContent = '';
        result.classList.remove('is-error');
        if (!ok) {
            return;
        }

        const button = feedbackForm.querySelector('button');
        button.disabled = true;
        try {
            const response = await sendData('/api/feedback', { name: name, email: email, message: message });
            if (response.ok) {
                result.textContent = 'Спасибо! Сообщение отправлено.';
                feedbackForm.reset();
            } else {
                result.classList.add('is-error');
                result.textContent = await getErrorText(response);
            }
        } catch (error) {
            console.log(error);
            result.classList.add('is-error');
            result.textContent = 'Не удалось отправить сообщение. Сервер не отвечает, попробуйте позже.';
        }
        button.disabled = false;
    });
}


// ===== популярные упражнения на главной =====

const popularList = document.querySelector('#popular-list');

async function showPopular() {
    const status = document.querySelector('#popular-status');
    try {
        const exercises = await loadExercises();
        // показываем первые 8 упражнений
        for (const exercise of exercises.slice(0, 8)) {
            popularList.append(createCard(exercise));
        }
        status.classList.add('is-hidden');
    } catch (error) {
        console.log(error);
        status.textContent = 'Не удалось загрузить упражнения. Сервер не отвечает.';
    }
}

if (popularList) {
    showPopular();
}


// ===== каталог: загрузка, фильтр по группам мышц и сортировка =====

const filterForm = document.querySelector('#filter-form');

if (filterForm) {
    const list = document.querySelector('#exercise-list');
    const chips = document.querySelectorAll('#muscle-chips .chip');

    // группу мышц можно передать в адресе: catalog.html?muscle=legs
    let muscle = new URLSearchParams(window.location.search).get('muscle') || '';

    function filterCards() {
        const search = document.querySelector('#search').value.toLowerCase().trim();
        const cards = list.querySelectorAll('li');
        let count = 0;

        for (const card of cards) {
            const name = card.querySelector('h3').textContent.toLowerCase();

            if (name.includes(search) && (muscle === '' || card.dataset.muscle === muscle)) {
                card.classList.remove('is-hidden');
                count++;
            } else {
                card.classList.add('is-hidden');
            }
        }

        const nothing = document.querySelector('#nothing-found');
        if (count === 0) {
            nothing.classList.remove('is-hidden');
        } else {
            nothing.classList.add('is-hidden');
        }

        document.querySelector('#found-title').textContent = 'Найдено упражнений: ' + count;
    }

    // подсвечиваем выбранную группу мышц
    function selectChip() {
        let muscleName = '';
        for (const chip of chips) {
            if (chip.dataset.muscle === muscle) {
                chip.classList.add('active');
                chip.setAttribute('aria-pressed', 'true');
                muscleName = chip.textContent;
            } else {
                chip.classList.remove('active');
                chip.setAttribute('aria-pressed', 'false');
            }
        }

        // ссылка «Подобрать тренировку на эту группу»
        const box = document.querySelector('#workout-link-box');
        if (muscle === '') {
            box.classList.add('is-hidden');
        } else {
            const link = document.querySelector('#workout-link');
            link.href = 'workout.html?type=' + muscle;
            link.textContent = 'Подобрать тренировку: ' + muscleName;
            box.classList.remove('is-hidden');
        }
    }

    function sortCards() {
        const sort = document.querySelector('#sort').value;
        const array = Array.from(list.querySelectorAll('li'));

        if (sort === 'level') {
            array.sort(function (a, b) {
                return a.dataset.level - b.dataset.level;
            });
        } else {
            array.sort(function (a, b) {
                return a.querySelector('h3').textContent.localeCompare(b.querySelector('h3').textContent);
            });
        }

        // переставляем карточки в новом порядке
        for (const card of array) {
            list.append(card);
        }
    }

    async function showCatalog() {
        const status = document.querySelector('#catalog-status');
        try {
            const exercises = await loadExercises();
            for (const exercise of exercises) {
                list.append(createCard(exercise));
            }
            status.classList.add('is-hidden');
            sortCards();
            filterCards();
        } catch (error) {
            console.log(error);
            status.textContent = 'Не удалось загрузить упражнения. Сервер не отвечает.';
        }
    }

    for (const chip of chips) {
        chip.addEventListener('click', function () {
            muscle = chip.dataset.muscle;
            selectChip();
            filterCards();
        });
    }

    filterForm.addEventListener('submit', function (event) {
        event.preventDefault();
        filterCards();
    });
    document.querySelector('#search').addEventListener('input', filterCards);
    document.querySelector('#sort').addEventListener('change', sortCards);

    selectChip();
    showCatalog();
}


// ===== страница одного упражнения (exercise.html?id=1) =====

const exerciseName = document.querySelector('#exercise-name');

// добавляет пункты в список, текст разделён переносами строк
function fillList(selector, text) {
    const list = document.querySelector(selector);
    for (const line of text.split('\n')) {
        const li = document.createElement('li');
        li.textContent = line;
        list.append(li);
    }
}

async function showExercise() {
    // номер упражнения берём из адреса страницы
    const id = new URLSearchParams(window.location.search).get('id');

    try {
        const response = await fetch('/api/exercises/' + id);
        if (response.status === 404 || response.status === 422) {
            exerciseName.textContent = 'Упражнение не найдено';
            return;
        }
        if (!response.ok) {
            throw new Error('Ошибка сервера: ' + response.status);
        }

        const exercise = await response.json();
        document.title = exercise.name + ' – GymLog';
        exerciseName.textContent = exercise.name;

        const badges = document.querySelector('#exercise-badges');
        for (const text of [exercise.muscle_name, LEVELS[exercise.level]]) {
            const badge = document.createElement('span');
            badge.className = 'badge';
            badge.textContent = text;
            badges.append(badge);
        }

        const img = document.createElement('img');
        img.className = 'exercise-img';
        img.src = 'img/exercises/' + exercise.image;
        img.alt = exercise.image_alt;
        img.width = 400;
        img.height = 300;
        document.querySelector('#exercise-image').append(img);

        document.querySelector('#exercise-description').textContent = exercise.description;

        let params = 'Основные мышцы: ' + exercise.main_muscles;
        if (exercise.extra_muscles) {
            params += '\nДополнительно работают: ' + exercise.extra_muscles;
        }
        params += '\nСнаряжение: ' + exercise.equipment;
        params += '\nРекомендация: ' + exercise.recommendation;
        fillList('#exercise-params', params);

        fillList('#exercise-steps', exercise.steps);
        fillList('#exercise-mistakes', exercise.mistakes);

        document.querySelector('#exercise-workout').href = 'workout.html?type=' + exercise.muscle;
        document.querySelector('#exercise-info').classList.remove('is-hidden');
    } catch (error) {
        console.log(error);
        exerciseName.textContent = 'Не удалось загрузить упражнение';
    }
}

if (exerciseName) {
    showExercise();
}


// ===== вход и регистрация =====
// обе формы в одном блоке, какую показать – смотрим по адресу (#register или #login)

const loginBox = document.querySelector('#login-box');
const registerBox = document.querySelector('#register-box');

function showAuthForm() {
    const isRegister = window.location.hash === '#register';
    if (isRegister) {
        loginBox.classList.add('is-hidden');
        registerBox.classList.remove('is-hidden');
        document.title = 'Регистрация – GymLog';
    } else {
        registerBox.classList.add('is-hidden');
        loginBox.classList.remove('is-hidden');
        document.title = 'Вход – GymLog';
    }
}

if (loginBox) {
    showAuthForm();

    // hashchange срабатывает, когда меняется часть адреса после #
    window.addEventListener('hashchange', function () {
        showAuthForm();
        // ставим курсор в первое поле открытой формы
        if (window.location.hash === '#register') {
            document.querySelector('#reg-name').focus();
        } else {
            document.querySelector('#login-email').focus();
        }
    });
}

const loginForm = document.querySelector('#login-form');

if (loginForm) {
    loginForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        const email = document.querySelector('#login-email').value.trim();
        const password = document.querySelector('#login-password').value;
        const result = document.querySelector('#login-result');
        let ok = true;

        const emailError = checkEmail(email);
        showError('login-email', emailError);
        if (emailError !== '') {
            ok = false;
        }

        if (password === '') {
            showError('login-password', 'Введите пароль');
            ok = false;
        } else {
            showError('login-password', '');
        }

        result.textContent = '';
        if (!ok) {
            return;
        }

        try {
            const response = await sendData('/api/login', { email: email, password: password });
            if (response.ok) {
                rememberLogin(true);
                window.location.href = 'diary.html';
            } else {
                result.textContent = await getErrorText(response);
            }
        } catch (error) {
            console.log(error);
            result.textContent = 'Сервер не отвечает, попробуйте позже';
        }
    });
}

const registerForm = document.querySelector('#register-form');

if (registerForm) {
    registerForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        const name = document.querySelector('#reg-name').value.trim();
        const email = document.querySelector('#reg-email').value.trim();
        // пробелы по краям пароля не считаем (сервер их тоже обрезает)
        const password = document.querySelector('#reg-password').value.trim();
        const result = document.querySelector('#register-result');
        let ok = true;

        if (name.length < 2 || name.length > 50) {
            showError('reg-name', 'Имя должно быть от 2 до 50 символов');
            ok = false;
        } else {
            showError('reg-name', '');
        }

        const emailError = checkEmail(email);
        showError('reg-email', emailError);
        if (emailError !== '') {
            ok = false;
        }

        if (password.length < 6 || password.length > 50) {
            showError('reg-password', 'Пароль от 6 до 50 символов, пробелы по краям не считаются');
            ok = false;
        } else {
            showError('reg-password', '');
        }

        result.textContent = '';
        if (!ok) {
            return;
        }

        try {
            const response = await sendData('/api/register', { name: name, email: email, password: password });
            if (response.ok) {
                // после регистрации сервер сразу выполняет вход, открываем профиль
                rememberLogin(true);
                window.location.href = 'profile.html?new=1';
            } else {
                result.textContent = await getErrorText(response);
            }
        } catch (error) {
            console.log(error);
            result.textContent = 'Сервер не отвечает, попробуйте позже';
        }
    });
}


// ===== дневник =====

const diaryForm = document.querySelector('#diary-form');
let editingId = null;   // номер записи, которую сейчас меняем (null – добавляем новую)

// результат: 4 × 8, 50 кг (вес можно не указывать), для планки 3 × 1 мин
function recordText(record) {
    let text = record.sets + ' × ' + record.reps;
    if (record.measure === 'time') {
        text = record.sets + ' × ' + timeText(record.seconds);
    }
    if (record.weight !== null) {
        text += ', ' + kg(record.weight) + '\u00a0кг';
    }
    return text;
}

// ячейка таблицы; before и after – подписи, которые видны на телефоне (например «Б 34», «200 г»)
function addCell(row, text, before, after) {
    const cell = document.createElement('td');
    cell.textContent = text;
    if (before) {
        cell.dataset.before = before;
    }
    if (after) {
        cell.dataset.after = after;
    }
    row.append(cell);
}

// кнопка-ссылка в таблице: «Изменить», «Удалить»
function createLinkButton(text, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link-btn';
    button.textContent = text;
    button.addEventListener('click', onClick);
    return button;
}

// показывает записи в таблице
function showRecords(records, filtered) {
    const table = document.querySelector('#records');
    const empty = document.querySelector('#no-records');
    table.textContent = '';

    if (records.length === 0) {
        if (filtered) {
            empty.textContent = 'По этому отбору записей нет.';
        } else {
            empty.textContent = 'Записей пока нет. Добавьте первую тренировку.';
        }
        empty.classList.remove('is-hidden');
    } else {
        empty.classList.add('is-hidden');
    }

    for (const record of records) {
        const row = document.createElement('tr');
        addCell(row, niceDate(record.date));
        addCell(row, record.exercise);
        addCell(row, recordText(record));

        const cell = document.createElement('td');
        cell.className = 'actions';
        const edit = createLinkButton('Изменить', function () {
            startEdit(record);
        });
        edit.classList.add('edit-btn');
        const remove = createLinkButton('Удалить', function () {
            deleteRecord(record.id);
        });
        cell.append(edit, remove);
        row.append(cell);
        table.append(row);
    }
}

// итог за 7 дней: сюда приходят только записи за неделю (сервер отбирает их по датам)
function showSummary(records) {
    const days = [];
    let sets = 0;
    let total = 0;

    for (const record of records) {
        if (!days.includes(record.date)) {
            days.push(record.date);
        }
        sets += record.sets;
        if (record.weight !== null) {
            total += record.sets * record.reps * record.weight;
        }
    }

    document.querySelector('#sum-workouts').textContent = days.length;
    document.querySelector('#sum-sets').textContent = sets;
    document.querySelector('#sum-weight').textContent = Math.round(total);
}

// загружает записи с сервера, filter – отбор по упражнению и датам
async function fetchRecords(filter) {
    const params = new URLSearchParams();
    if (filter.exercise) {
        params.set('exercise_id', filter.exercise);
    }
    if (filter.from) {
        params.set('date_from', filter.from);
    }
    if (filter.to) {
        params.set('date_to', filter.to);
    }

    let url = '/api/records';
    if (params.toString() !== '') {
        url += '?' + params.toString();
    }

    const response = await fetch(url);
    if (!response.ok) {
        throw new Error('Ошибка сервера: ' + response.status);
    }
    return await response.json();
}

// отбор, который сейчас выбран над таблицей
function currentFilter() {
    return {
        exercise: document.querySelector('#filter-exercise').value,
        from: document.querySelector('#filter-from').value,
        to: document.querySelector('#filter-to').value
    };
}

// обновляет таблицу (с учётом отбора) и итог за неделю
async function loadRecords() {
    const filter = currentFilter();
    const filtered = filter.exercise !== '' || filter.from !== '' || filter.to !== '';
    showRecords(await fetchRecords(filter), filtered);

    // неделя считается по местной дате: сегодня и 6 дней до него, будущие даты не попадают
    showSummary(await fetchRecords({ from: daysAgoText(6), to: todayText() }));
}

async function openDiary() {
    const status = document.querySelector('#diary-status');

    try {
        // если пользователь не вошёл, сервер ответит 401
        const response = await fetch('/api/records');
        status.classList.add('is-hidden');

        if (response.status === 401) {
            document.querySelector('#diary-guest').classList.remove('is-hidden');
            return;
        }
        if (!response.ok) {
            throw new Error('Ошибка сервера: ' + response.status);
        }

        document.querySelector('#diary-content').classList.remove('is-hidden');
        // дату в будущем выбрать нельзя
        for (const id of ['date', 'filter-from', 'filter-to']) {
            document.querySelector('#' + id).max = todayText();
        }
        document.querySelector('#date').value = todayText();

        const exercises = await loadExercises();
        await fillExerciseSelect(document.querySelector('#exercise'), exercises);
        await fillExerciseSelect(document.querySelector('#filter-exercise'), exercises);
        await loadRecords();
    } catch (error) {
        console.log(error);
        status.classList.remove('is-hidden');
        status.textContent = 'Не удалось загрузить дневник. Сервер не отвечает.';
    }
}

// для планки поле «Повторы» превращается в «Секунд в подходе», а вес не нужен
function updateRepsField() {
    const label = document.querySelector('label[for=reps]');
    const reps = document.querySelector('#reps');
    const isTime = isTimeExercise(document.querySelector('#exercise'));
    if (isTime) {
        label.textContent = 'Секунд в подходе';
        reps.max = 600;
        document.querySelector('#weight').value = '';
        document.querySelector('#weight-field').classList.add('is-hidden');
    } else {
        label.textContent = 'Повторы';
        reps.max = 50;
        document.querySelector('#weight-field').classList.remove('is-hidden');
    }
    showError('reps', '');
}

// открывает запись в форме, чтобы её изменить
function startEdit(record) {
    editingId = record.id;
    for (const id of ['date', 'exercise', 'sets', 'reps', 'weight']) {
        showError(id, '');
    }

    document.querySelector('#date').value = record.date;
    document.querySelector('#exercise').value = record.exercise_id;
    updateRepsField();
    document.querySelector('#sets').value = record.sets;
    if (record.measure === 'time') {
        document.querySelector('#reps').value = record.seconds;
    } else {
        document.querySelector('#reps').value = record.reps;
    }
    if (record.weight === null) {
        document.querySelector('#weight').value = '';
    } else {
        document.querySelector('#weight').value = record.weight;
    }

    document.querySelector('#diary-form-title').textContent = 'Изменить запись';
    document.querySelector('#diary-submit').textContent = 'Сохранить изменения';
    document.querySelector('#diary-cancel').classList.remove('is-hidden');
    document.querySelector('#diary-result').textContent = '';

    document.querySelector('#diary-form-title').scrollIntoView({ behavior: 'smooth' });
    document.querySelector('#sets').focus({ preventScroll: true });
}

// возвращает форму к добавлению новой записи
function stopEdit() {
    editingId = null;
    diaryForm.reset();
    updateRepsField();
    document.querySelector('#date').value = todayText();
    document.querySelector('#diary-form-title').textContent = 'Новая запись';
    document.querySelector('#diary-submit').textContent = 'Сохранить';
    document.querySelector('#diary-cancel').classList.add('is-hidden');
}

async function deleteRecord(id) {
    if (!confirm('Удалить запись?')) {
        return;
    }
    const result = document.querySelector('#diary-result');
    try {
        const response = await fetch('/api/records/' + id, { method: 'DELETE' });
        if (response.ok) {
            if (editingId === id) {
                stopEdit();
            }
            result.textContent = 'Запись удалена';
            await loadRecords();
        } else {
            result.textContent = await getErrorText(response);
        }
    } catch (error) {
        console.log(error);
        result.textContent = 'Не удалось удалить запись. Сервер не отвечает.';
    }
}

if (diaryForm) {
    openDiary();

    document.querySelector('#exercise').addEventListener('change', updateRepsField);
    document.querySelector('#diary-cancel').addEventListener('click', function () {
        stopEdit();
        document.querySelector('#diary-result').textContent = '';
    });

    diaryForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        const date = document.querySelector('#date').value;
        const exercise = document.querySelector('#exercise').value;
        const sets = document.querySelector('#sets').value;
        const reps = document.querySelector('#reps').value;
        const weight = document.querySelector('#weight').value;
        const result = document.querySelector('#diary-result');
        let ok = checkDate('date');

        if (exercise === '') {
            showError('exercise', 'Выберите упражнение');
            ok = false;
        } else {
            showError('exercise', '');
        }

        if (sets === '' || Number(sets) < 1 || Number(sets) > 10) {
            showError('sets', 'Подходов должно быть от 1 до 10');
            ok = false;
        } else {
            showError('sets', '');
        }

        const isTime = isTimeExercise(document.querySelector('#exercise'));
        if (isTime && (reps === '' || Number(reps) < 5 || Number(reps) > 600)) {
            showError('reps', 'Время подхода от 5 до 600 секунд');
            ok = false;
        } else if (!isTime && (reps === '' || Number(reps) < 1 || Number(reps) > 50)) {
            showError('reps', 'Повторов должно быть от 1 до 50');
            ok = false;
        } else {
            showError('reps', '');
        }

        // вес можно не писать, например для подтягиваний, а у планки его нет совсем
        if (!isTime && weight !== '' && (Number(weight) < 0 || Number(weight) > 500)) {
            showError('weight', 'Вес должен быть от 0 до 500 кг');
            ok = false;
        } else {
            showError('weight', '');
        }

        if (!ok) {
            result.textContent = '';
            return;
        }

        const record = {
            exercise_id: Number(exercise),
            date: date,
            sets: Number(sets),
            weight: null
        };
        // для планки в поле записаны секунды, для остальных упражнений – повторы и вес
        if (isTime) {
            record.seconds = Number(reps);
        } else {
            record.reps = Number(reps);
            if (weight !== '') {
                record.weight = Number(weight);
            }
        }

        try {
            let response;
            if (editingId === null) {
                response = await sendData('/api/records', record);
            } else {
                response = await sendData('/api/records/' + editingId, record, 'PUT');
            }

            if (response.ok) {
                if (editingId === null) {
                    result.textContent = 'Запись сохранена';
                } else {
                    result.textContent = 'Изменения сохранены';
                }
                stopEdit();
                await loadRecords();
            } else {
                result.textContent = await getErrorText(response);
            }
        } catch (error) {
            console.log(error);
            result.textContent = 'Не удалось сохранить запись. Сервер не отвечает.';
        }
    });

    // отбор записей по упражнению и датам
    document.querySelector('#records-filter').addEventListener('submit', async function (event) {
        event.preventDefault();
        const filter = currentFilter();
        if (filter.from !== '' && filter.to !== '' && filter.from > filter.to) {
            showError('filter-to', 'Дата «по» раньше даты «с»');
            return;
        }
        showError('filter-to', '');
        try {
            await loadRecords();
        } catch (error) {
            console.log(error);
        }
    });

    document.querySelector('#filter-reset').addEventListener('click', async function () {
        document.querySelector('#records-filter').reset();
        showError('filter-to', '');
        await loadRecords();
    });
}


// ===== профиль: данные о себе =====

const profileForm = document.querySelector('#profile-form');

// пустое поле -> null, иначе число
function numberOrNull(value) {
    if (value === '') {
        return null;
    }
    return Number(value);
}

// проверяет число в поле: можно не заполнять, но если заполнено - от min до max
function checkRange(id, min, max, text) {
    const value = document.querySelector('#' + id).value;
    if (value !== '' && (Number(value) < min || Number(value) > max)) {
        showError(id, text);
        return false;
    }
    showError(id, '');
    return true;
}

async function openProfile() {
    const status = document.querySelector('#profile-status');

    try {
        const response = await fetch('/api/profile');
        status.classList.add('is-hidden');

        if (response.status === 401) {
            document.querySelector('#profile-guest').classList.remove('is-hidden');
            return;
        }
        if (!response.ok) {
            throw new Error('Ошибка сервера: ' + response.status);
        }

        const profile = await response.json();
        document.querySelector('#profile-email').textContent = profile.email;
        document.querySelector('#profile-name').value = profile.name;
        if (profile.age !== null) {
            document.querySelector('#profile-age').value = profile.age;
        }
        if (profile.height !== null) {
            document.querySelector('#profile-height').value = profile.height;
        }
        if (profile.weight !== null) {
            document.querySelector('#profile-weight').value = profile.weight;
        }

        // после регистрации показываем подсказку
        if (new URLSearchParams(window.location.search).get('new') === '1') {
            document.querySelector('#profile-welcome').classList.remove('is-hidden');
        }

        document.querySelector('#profile-content').classList.remove('is-hidden');
        document.querySelector('#st-date').value = todayText();
        document.querySelector('#st-date').max = todayText();

        await fillExerciseSelect(document.querySelector('#st-exercise'));
        await loadStrength();
    } catch (error) {
        console.log(error);
        status.classList.remove('is-hidden');
        status.textContent = 'Не удалось загрузить профиль. Сервер не отвечает.';
    }
}

if (profileForm) {
    openProfile();

    profileForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        const name = document.querySelector('#profile-name').value.trim();
        const result = document.querySelector('#profile-result');
        let ok = true;

        if (name.length < 2 || name.length > 50) {
            showError('profile-name', 'Имя должно быть от 2 до 50 символов');
            ok = false;
        } else {
            showError('profile-name', '');
        }

        if (!checkRange('profile-age', 10, 100, 'Возраст должен быть от 10 до 100 лет')) {
            ok = false;
        }
        if (!checkRange('profile-height', 100, 250, 'Рост должен быть от 100 до 250 см')) {
            ok = false;
        }
        if (!checkRange('profile-weight', 30, 300, 'Вес должен быть от 30 до 300 кг')) {
            ok = false;
        }

        result.classList.remove('is-error');
        if (!ok) {
            result.textContent = '';
            return;
        }

        try {
            const response = await sendData('/api/profile', {
                name: name,
                age: numberOrNull(document.querySelector('#profile-age').value),
                height: numberOrNull(document.querySelector('#profile-height').value),
                weight: numberOrNull(document.querySelector('#profile-weight').value)
            });

            if (response.ok) {
                result.textContent = 'Данные сохранены';
            } else {
                result.classList.add('is-error');
                result.textContent = await getErrorText(response);
            }
        } catch (error) {
            console.log(error);
            result.classList.add('is-error');
            result.textContent = 'Не удалось сохранить данные. Сервер не отвечает.';
        }
    });

    document.querySelector('#logout-btn').addEventListener('click', async function () {
        await sendData('/api/logout', {});
        rememberLogin(false);
        window.location.href = 'index.html';
    });
}


// ===== профиль: силовые показатели и прогресс =====

const strengthForm = document.querySelector('#strength-form');

// 60 кг × 5, «свой вес × 8» или для планки «1 мин 30 с»
function liftText(item) {
    if (item.measure === 'time') {
        return timeText(item.seconds);
    }
    if (item.weight === 0) {
        return 'свой вес × ' + item.reps;
    }
    return kg(item.weight) + '\u00a0кг × ' + item.reps;
}

// разница между первым и последним результатом
function diffText(first, last) {
    if (first.measure === 'time') {
        const timeDiff = last.seconds - first.seconds;
        if (timeDiff === 0) {
            return { text: 'без изменений', up: null };
        }
        const percent = Math.round(timeDiff / first.seconds * 100);
        const text = (timeDiff > 0 ? '+' : '-') + timeText(Math.abs(timeDiff)) +
            ' (' + (percent > 0 ? '+' : '') + percent + ' %)';
        return { text: text, up: timeDiff > 0 };
    }

    const weightDiff = last.weight - first.weight;
    const repsDiff = last.reps - first.reps;

    if (weightDiff !== 0) {
        let text = (weightDiff > 0 ? '+' : '') + kg(weightDiff) + ' кг';
        if (first.weight > 0) {
            const percent = Math.round(weightDiff / first.weight * 100);
            text += ' (' + (percent > 0 ? '+' : '') + percent + ' %)';
        }
        return { text: text, up: weightDiff > 0 };
    }
    if (repsDiff !== 0) {
        const word = plural(Math.abs(repsDiff), 'повтор', 'повтора', 'повторов');
        return { text: (repsDiff > 0 ? '+' : '') + repsDiff + ' ' + word, up: repsDiff > 0 };
    }
    return { text: 'без изменений', up: null };
}

function showStrength(items) {
    const list = document.querySelector('#progress-list');
    list.textContent = '';

    if (items.length === 0) {
        document.querySelector('#no-strength').classList.remove('is-hidden');
        return;
    }
    document.querySelector('#no-strength').classList.add('is-hidden');

    // группируем результаты по упражнениям (сервер уже отсортировал по дате)
    const groups = {};
    const order = [];
    for (const item of items) {
        if (!groups[item.exercise_id]) {
            groups[item.exercise_id] = [];
            order.push(item.exercise_id);
        }
        groups[item.exercise_id].push(item);
    }

    for (const id of order) {
        const group = groups[id];
        const first = group[0];
        const last = group[group.length - 1];

        const li = document.createElement('li');
        li.className = 'progress-item';

        const title = document.createElement('h3');
        title.textContent = last.exercise;

        const now = document.createElement('p');
        now.textContent = 'Сейчас: ' + liftText(last) + ' (' + niceDate(last.date) + ')';

        const info = document.createElement('p');
        if (group.length === 1) {
            info.className = 'muted';
            info.textContent = 'Это первый результат. Добавьте новый позже, чтобы увидеть разницу.';
        } else {
            const days = Math.round((new Date(last.date) - new Date(first.date)) / 86400000);
            const diff = diffText(first, last);

            info.textContent = 'Было: ' + liftText(first) + ' (' + niceDate(first.date) + '). Изменение за ' +
                days + ' ' + plural(days, 'день', 'дня', 'дней') + ': ';

            const badge = document.createElement('span');
            badge.className = 'diff';
            if (diff.up === true) {
                badge.classList.add('up');
            } else if (diff.up === false) {
                badge.classList.add('down');
            }
            badge.textContent = diff.text;
            info.append(badge);
        }

        li.append(title, now, info, createHistory(group));
        list.append(li);
    }
}

// история результатов по одному упражнению (раскрывается по нажатию)
function createHistory(group) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'История (' + group.length + ')';

    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    const table = document.createElement('table');
    const head = document.createElement('tr');
    for (const text of ['Дата', 'Результат', '']) {
        const th = document.createElement('th');
        th.textContent = text;
        head.append(th);
    }
    table.append(head);

    for (const item of group) {
        const row = document.createElement('tr');
        addCell(row, niceDate(item.date));
        addCell(row, liftText(item));

        const cell = document.createElement('td');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'link-btn';
        button.textContent = 'Удалить';
        button.addEventListener('click', function () {
            deleteStrength(item.id);
        });
        cell.append(button);
        row.append(cell);
        table.append(row);
    }

    wrap.append(table);
    details.append(summary, wrap);
    return details;
}

async function loadStrength() {
    const response = await fetch('/api/strength');
    if (!response.ok) {
        throw new Error('Ошибка сервера: ' + response.status);
    }
    showStrength(await response.json());
}

async function deleteStrength(id) {
    if (!confirm('Удалить результат?')) {
        return;
    }
    try {
        const response = await fetch('/api/strength/' + id, { method: 'DELETE' });
        if (response.ok) {
            await loadStrength();
        }
    } catch (error) {
        console.log(error);
    }
}

// проверяет поля «минуты» и «секунды» и возвращает время в секундах (или null, если ошибка)
function readTime() {
    const minutes = document.querySelector('#st-minutes').value;
    const seconds = document.querySelector('#st-seconds').value;
    let ok = true;

    // пустое поле считаем нулём: можно написать только минуты или только секунды
    if (minutes !== '' && (Number(minutes) < 0 || Number(minutes) > 60 || !Number.isInteger(Number(minutes)))) {
        showError('st-minutes', 'Минут от 0 до 60');
        ok = false;
    } else {
        showError('st-minutes', '');
    }
    if (seconds !== '' && (Number(seconds) < 0 || Number(seconds) > 59 || !Number.isInteger(Number(seconds)))) {
        showError('st-seconds', 'Секунд от 0 до 59');
        ok = false;
    } else {
        showError('st-seconds', '');
    }
    if (!ok) {
        return null;
    }

    const total = Number(minutes) * 60 + Number(seconds);
    if (total < 5 || total > 3600) {
        showError('st-seconds', 'Время от 5 секунд до 60 минут');
        return null;
    }
    return total;
}

if (strengthForm) {
    // для планки вместо веса и повторов показываем минуты и секунды
    document.querySelector('#st-exercise').addEventListener('change', function () {
        const isTime = isTimeExercise(this);
        if (isTime) {
            document.querySelector('#st-reps-fields').classList.add('is-hidden');
            document.querySelector('#st-time-fields').classList.remove('is-hidden');
        } else {
            document.querySelector('#st-time-fields').classList.add('is-hidden');
            document.querySelector('#st-reps-fields').classList.remove('is-hidden');
        }
    });

    strengthForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        const exerciseSelect = document.querySelector('#st-exercise');
        const exercise = exerciseSelect.value;
        const date = document.querySelector('#st-date').value;
        const weight = document.querySelector('#st-weight').value;
        const reps = document.querySelector('#st-reps').value;
        const result = document.querySelector('#strength-result');
        let ok = true;

        if (exercise === '') {
            showError('st-exercise', 'Выберите упражнение');
            ok = false;
        } else {
            showError('st-exercise', '');
        }

        if (!checkDate('st-date')) {
            ok = false;
        }

        const data = { exercise_id: Number(exercise), date: date };

        if (exercise !== '' && isTimeExercise(exerciseSelect)) {
            // планка: только время
            const seconds = readTime();
            if (seconds === null) {
                ok = false;
            }
            data.seconds = seconds;
        } else {
            if (weight === '' || Number(weight) < 0 || Number(weight) > 500) {
                showError('st-weight', 'Вес от 0 до 500 кг (0 – свой вес)');
                ok = false;
            } else {
                showError('st-weight', '');
            }

            if (reps === '' || Number(reps) < 1 || Number(reps) > 100) {
                showError('st-reps', 'Повторов должно быть от 1 до 100');
                ok = false;
            } else {
                showError('st-reps', '');
            }
            data.weight = Number(weight);
            data.reps = Number(reps);
        }

        result.classList.remove('is-error');
        if (!ok) {
            result.textContent = '';
            return;
        }

        try {
            const response = await sendData('/api/strength', data);

            if (response.ok) {
                result.textContent = 'Результат добавлен';
                document.querySelector('#st-weight').value = '';
                document.querySelector('#st-reps').value = '';
                document.querySelector('#st-minutes').value = '';
                document.querySelector('#st-seconds').value = '';
                await loadStrength();
            } else {
                result.classList.add('is-error');
                result.textContent = await getErrorText(response);
            }
        } catch (error) {
            console.log(error);
            result.classList.add('is-error');
            result.textContent = 'Не удалось сохранить результат. Сервер не отвечает.';
        }
    });
}


// ===== подбор тренировки =====

const workoutForm = document.querySelector('#workout-form');

async function makeWorkout() {
    const type = document.querySelector('#workout-type').value;
    const minutes = document.querySelector('input[name="minutes"]:checked').value;
    const error = document.querySelector('#workout-error');
    error.textContent = '';

    try {
        const response = await fetch('/api/workout?type=' + type + '&minutes=' + minutes);
        if (!response.ok) {
            error.textContent = await getErrorText(response);
            return;
        }
        showWorkout(await response.json());
    } catch (err) {
        console.log(err);
        error.textContent = 'Не удалось подобрать тренировку. Сервер не отвечает.';
    }
}

function showWorkout(workout) {
    document.querySelector('#workout-title').textContent = 'Тренировка: ' + workout.type;

    const count = workout.exercises.length;
    document.querySelector('#workout-summary').textContent = 'Выбрано время: ' + workout.minutes + ' мин. ' +
        count + ' ' + plural(count, 'упражнение', 'упражнения', 'упражнений') +
        ', примерно ' + workout.total + ' мин вместе с разминкой и заминкой.';

    const note = document.querySelector('#workout-note');
    if (workout.note) {
        note.textContent = workout.note;
        note.classList.remove('is-hidden');
    } else {
        note.classList.add('is-hidden');
    }

    const list = document.querySelector('#workout-list');
    list.textContent = '';

    workout.exercises.forEach(function (exercise, index) {
        const li = document.createElement('li');
        li.className = 'workout-item';

        const img = document.createElement('img');
        img.src = 'img/exercises/' + exercise.image;
        img.alt = exercise.image_alt;
        img.width = 90;
        img.height = 68;

        const box = document.createElement('div');

        const title = document.createElement('h3');
        const link = document.createElement('a');
        link.href = 'exercise.html?id=' + exercise.id;
        link.textContent = (index + 1) + '. ' + exercise.name;
        title.append(link);

        const sets = document.createElement('p');
        sets.className = 'workout-sets';
        sets.textContent = exercise.sets + ' ' + plural(exercise.sets, 'подход', 'подхода', 'подходов') +
            ' по ' + exercise.reps;

        const rest = document.createElement('p');
        rest.textContent = exercise.muscle_name + ' · отдых между подходами ' + exercise.rest;

        box.append(title, sets, rest);
        li.append(img, box);
        list.append(li);
    });

    const result = document.querySelector('#workout-result');
    result.classList.remove('is-hidden');
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

if (workoutForm) {
    // тип тренировки можно передать в адресе: workout.html?type=legs
    const type = new URLSearchParams(window.location.search).get('type');
    if (type && document.querySelector('#workout-type option[value="' + type + '"]')) {
        document.querySelector('#workout-type').value = type;
    }

    workoutForm.addEventListener('submit', function (event) {
        event.preventDefault();
        makeWorkout();
    });
    document.querySelector('#workout-again').addEventListener('click', makeWorkout);
}


// ===== КБЖУ продуктов (внешний источник: Open Food Facts) =====

const foodForm = document.querySelector('#food-form');
let foods = [];        // найденные продукты, чтобы пересчитать порцию без нового запроса
const foodCache = {};  // уже найденные запросы: Open Food Facts разрешает не больше 10 поисков в минуту

// число -> текст: калории целым числом, граммы с одной цифрой после запятой
function formatValue(value, isKcal) {
    if (value === null) {
        return '–';
    }
    if (isKcal) {
        return String(Math.round(value));
    }
    return String(Math.round(value * 10) / 10).replace('.', ',');
}

// достаёт из ответа нужные нам поля
function readFood(product) {
    const n = product.nutriments || {};
    let kcal = null;
    if (n['energy-kcal_100g'] !== undefined) {
        kcal = Number(n['energy-kcal_100g']);
    } else if (n['energy_100g'] !== undefined) {
        kcal = Number(n['energy_100g']) / 4.184;   // кДж -> ккал
    }

    function value(key) {
        if (n[key] === undefined || n[key] === '') {
            return null;
        }
        return Number(n[key]);
    }

    // название бывает пустым или из одних пробелов, тогда берём другое
    const name = (product.product_name_ru || '').trim() || (product.product_name || '').trim();

    return {
        name: name,
        brand: (product.brands || '').trim(),
        kcal: kcal,
        protein: value('proteins_100g'),
        fat: value('fat_100g'),
        carbs: value('carbohydrates_100g')
    };
}

// ряд из четырёх плиток: ккал, белки, жиры, углеводы
function createMacros(food, grams) {
    const k = grams / 100;
    const ul = document.createElement('ul');
    ul.className = 'macros';

    const items = [
        ['ккал', food.kcal, true],
        ['белки, г', food.protein, false],
        ['жиры, г', food.fat, false],
        ['углев., г', food.carbs, false]
    ];

    for (const item of items) {
        const li = document.createElement('li');
        const b = document.createElement('b');
        b.textContent = formatValue(item[1] === null ? null : item[1] * k, item[2]);
        li.append(b, item[0]);
        ul.append(li);
    }
    return ul;
}

function showFoods() {
    const list = document.querySelector('#food-list');
    list.textContent = '';

    let grams = Number(document.querySelector('#food-grams').value);
    if (!(grams >= 1 && grams <= 2000)) {
        grams = 100;
    }

    for (const food of foods) {
        const li = document.createElement('li');
        li.className = 'panel food';

        const title = document.createElement('h3');
        title.textContent = food.name;

        const brand = document.createElement('p');
        brand.className = 'muted';
        brand.textContent = food.brand || 'Производитель не указан';

        const t100 = document.createElement('p');
        t100.className = 'macros-title';
        t100.textContent = 'На 100 г';

        const tPortion = document.createElement('p');
        tPortion.className = 'macros-title';
        tPortion.textContent = 'На порцию ' + grams + ' г';

        li.append(title, brand, t100, createMacros(food, 100), tPortion, createMacros(food, grams));

        // после входа продукт можно добавить в дневник питания
        if (foodDiaryOn) {
            const note = document.createElement('p');
            note.className = 'result food-added';
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-small add-food';
            button.textContent = 'В дневник';
            button.addEventListener('click', function () {
                addFood(food, button, note);
            });
            li.append(button, note);
        }
        list.append(li);
    }
}

// ищет продукты в Open Food Facts
// сайт иногда отвечает с ошибкой, поэтому пробуем по очереди:
// русский сайт, международный сайт и в конце через наш сервер
async function loadProducts(query) {
    const params = '?search_terms=' + encodeURIComponent(query) +
        '&search_simple=1&action=process&json=1&page_size=20' +
        '&fields=product_name,product_name_ru,brands,nutriments';
    const urls = [
        'https://ru.openfoodfacts.org/cgi/search.pl' + params,
        'https://world.openfoodfacts.org/cgi/search.pl' + params,
        '/api/food?q=' + encodeURIComponent(query)
    ];

    for (const url of urls) {
        try {
            const response = await fetch(url);
            if (response.ok) {
                const data = await response.json();
                return data.products || [];
            }
        } catch (error) {
            console.log('Не получилось: ' + url, error);
        }
    }
    throw new Error('Open Food Facts не отвечает');
}

async function searchFood() {
    const query = document.querySelector('#food-search').value.trim();
    const grams = document.querySelector('#food-grams').value;
    const status = document.querySelector('#food-status');
    let ok = true;

    if (query.length < 2) {
        showError('food-search', 'Введите название продукта (минимум 2 буквы)');
        ok = false;
    } else {
        showError('food-search', '');
    }

    if (grams === '' || Number(grams) < 1 || Number(grams) > 2000) {
        showError('food-grams', 'Порция от 1 до 2000 г');
        ok = false;
    } else {
        showError('food-grams', '');
    }

    if (!ok) {
        return;
    }

    foods = [];
    showFoods();
    status.textContent = 'Ищем продукты...';
    status.classList.remove('is-hidden');

    try {
        const key = query.toLowerCase();
        let products = foodCache[key];

        if (!products) {
            products = await loadProducts(query);
            foodCache[key] = products;
        }

        for (const product of products) {
            const food = readFood(product);
            // берём только продукты с названием и хотя бы калориями или белками
            if (food.name !== '' && (food.kcal !== null || food.protein !== null) && foods.length < 10) {
                foods.push(food);
            }
        }

        if (foods.length === 0) {
            status.textContent = 'Ничего не найдено. Попробуйте другое название.';
        } else {
            status.textContent = 'Найдено продуктов: ' + foods.length;
        }
        showFoods();
    } catch (error) {
        console.log(error);
        status.textContent = 'Не удалось загрузить данные о продуктах. Проверьте интернет или подождите минуту и попробуйте ещё раз.';
    }
}

// ===== дневник питания: что съел за день и сумма КБЖУ =====

let foodDiaryOn = false;   // вошёл ли пользователь (дневник питания есть только после входа)

function showFoodLog(data) {
    const table = document.querySelector('#food-log');
    table.textContent = '';

    if (data.items.length === 0) {
        document.querySelector('#no-food-log').classList.remove('is-hidden');
        document.querySelector('#food-log-table').classList.add('is-hidden');
    } else {
        document.querySelector('#no-food-log').classList.add('is-hidden');
        document.querySelector('#food-log-table').classList.remove('is-hidden');
    }

    for (const item of data.items) {
        const row = document.createElement('tr');
        addCell(row, item.product);
        addCell(row, formatValue(item.grams, false), '', 'г');
        addCell(row, formatValue(item.kcal, true), '', 'ккал');
        addCell(row, formatValue(item.protein, false), 'Б');
        addCell(row, formatValue(item.fat, false), 'Ж');
        addCell(row, formatValue(item.carbs, false), 'У');

        const cell = document.createElement('td');
        cell.className = 'actions';
        cell.append(createLinkButton('Удалить', function () {
            deleteFood(item.id);
        }));
        row.append(cell);
        table.append(row);
    }

    // строка «Итого за день»
    document.querySelector('#total-kcal').textContent = formatValue(data.total.kcal, true);
    document.querySelector('#total-protein').textContent = formatValue(data.total.protein, false);
    document.querySelector('#total-fat').textContent = formatValue(data.total.fat, false);
    document.querySelector('#total-carbs').textContent = formatValue(data.total.carbs, false);
}

async function loadFoodLog() {
    const day = document.querySelector('#food-date').value;
    const response = await fetch('/api/food-log?day=' + encodeURIComponent(day));

    // не вошёл – показываем ссылку на вход
    if (response.status === 401) {
        foodDiaryOn = false;
        document.querySelector('#food-diary-guest').classList.remove('is-hidden');
        return;
    }
    if (!response.ok) {
        throw new Error('Ошибка сервера: ' + response.status);
    }

    foodDiaryOn = true;
    document.querySelector('#food-diary-content').classList.remove('is-hidden');
    showFoodLog(await response.json());
}

// значение с одной цифрой после запятой (калории из кДж получаются с длинным хвостом)
function round1(value) {
    if (value === null) {
        return null;
    }
    return Math.round(value * 10) / 10;
}

async function addFood(food, button, note) {
    const grams = Number(document.querySelector('#food-grams').value);
    note.classList.remove('is-error');

    if (!(grams >= 1 && grams <= 2000)) {
        showError('food-grams', 'Порция от 1 до 2000 г');
        return;
    }
    if (!checkDate('food-date')) {
        note.classList.add('is-error');
        note.textContent = 'Проверьте дату в дневнике питания';
        return;
    }

    let product = food.name;
    if (food.brand) {
        product += ' (' + food.brand + ')';
    }

    button.disabled = true;
    try {
        const response = await sendData('/api/food-log', {
            date: document.querySelector('#food-date').value,
            product: product.slice(0, 100),
            grams: grams,
            kcal: round1(food.kcal),
            protein: round1(food.protein),
            fat: round1(food.fat),
            carbs: round1(food.carbs)
        });

        if (response.ok) {
            note.textContent = 'Добавлено: ' + grams + ' г';
            await loadFoodLog();
        } else {
            note.classList.add('is-error');
            note.textContent = await getErrorText(response);
        }
    } catch (error) {
        console.log(error);
        note.classList.add('is-error');
        note.textContent = 'Не удалось добавить. Сервер не отвечает.';
    }
    button.disabled = false;
}

async function deleteFood(id) {
    try {
        const response = await fetch('/api/food-log/' + id, { method: 'DELETE' });
        if (response.ok) {
            await loadFoodLog();
        }
    } catch (error) {
        console.log(error);
    }
}

async function openFoodDiary() {
    const dateInput = document.querySelector('#food-date');
    dateInput.value = todayText();
    dateInput.max = todayText();

    try {
        await loadFoodLog();
        // если продукты уже найдены, показываем у них кнопки «В дневник»
        if (foodDiaryOn && foods.length > 0) {
            showFoods();
        }
    } catch (error) {
        console.log(error);
    }

    dateInput.addEventListener('change', async function () {
        if (checkDate('food-date')) {
            await loadFoodLog();
        }
    });
}

if (foodForm) {
    openFoodDiary();

    foodForm.addEventListener('submit', function (event) {
        event.preventDefault();
        searchFood();
    });

    // быстрый поиск по кнопкам
    for (const chip of document.querySelectorAll('[data-food]')) {
        chip.addEventListener('click', function () {
            document.querySelector('#food-search').value = chip.dataset.food;
            searchFood();
        });
    }

    // при изменении порции пересчитываем без нового запроса
    document.querySelector('#food-grams').addEventListener('input', function () {
        if (foods.length > 0) {
            showFoods();
        }
    });
}
