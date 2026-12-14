(() => {
  "use strict";
  const find = (selector, root = document) => root.querySelector(selector);
  const list = find("ul");
  const create = find("#create");
  const input = find("#task");
  const star = find(".star", create);
  const theme = find("#theme");
  const bar = find("#bar");
  const status = find("#status");
  const root = document.documentElement;
  const tasksKey = "to-do-lis:tasks:v2";
  const themeKey = "to-do-lis:theme";
  const dataError = find("#data-error");
  const maxTitle = input.maxLength;
  let lastStored = null;
  let readOnly = false;
  function lockList(message) {
    readOnly = true;
    if (message) dataError.textContent = message;
    dataError.hidden = false;
    create.hidden = true;
    list.inert = true;
    find(".empty").hidden = true;
  }
  const failed = new Set();
  function storageFailure(key, failure) {
    if (failure) failed.add(key);
    else failed.delete(key);
    find("#storage-error").hidden = failed.size === 0;
  }
  function save(key, value) {
    try {
      if (key === tasksKey) {
        if (readOnly) return;
        if (localStorage.getItem(key) !== lastStored) {
          lockList("Список изменился в другой вкладке. Последнее изменение не записано. Обновите страницу, чтобы увидеть сохранённые задачи.");
          return;
        }
      }
      localStorage.setItem(key, value);
      if (key === tasksKey) lastStored = value;
      storageFailure(key,false);
    } catch { storageFailure(key,true) }
  }
  function readTasks() {
    let stored;
    try {
      lastStored = localStorage.getItem(tasksKey);
      stored = lastStored ?? localStorage.getItem("to-do-lis:tasks:v1");
      if (stored === null) return [];
    } catch {
      storageFailure(tasksKey,true);
      return [];
    }
    try {
      const records = JSON.parse(stored);
      if (!Array.isArray(records)) throw new Error();
      const parsed = records.map(t=>{
        if (typeof t?.text !== "string" || t.text.length > maxTitle || !t.text.trim() ||
            typeof t.done !== "boolean" || typeof t.priority !== "boolean") throw new Error();
        return {text:t.text,done:t.done,priority:t.priority};
      });
      if (lastStored !== null) return parsed;
      // Version 1 had no task IDs. Exclude at most one original copy of each
      // starter title, keeping edited rows, duplicates and the v1 backup.
      const oldTitles = new Set([
        "Подготовить презентацию к встрече", "Записаться к стоматологу",
        "Купить продукты на ужин", "Сделать утреннюю зарядку", "Разобрать почту"
      ]);
      const migrated = parsed.reverse().filter(t => !oldTitles.delete(t.text)).reverse();
      save(tasksKey,JSON.stringify(migrated));
      return migrated;
    } catch {
      lockList();
      return [];
    }
  }
  const tasks = readTasks();
  window.addEventListener("storage", event=>{
    if ((event.key === tasksKey || event.key === null) && event.newValue !== lastStored) {
      lockList("Список изменился в другой вкладке. Обновите страницу, чтобы увидеть сохранённые задачи.");
    }
  });
  const rows = new Map();
  function setTheme(dark) {
    root.dataset.theme = dark ? "dark" : "light";
    theme.setAttribute("aria-checked",String(dark));
    theme.title = dark ? "Включить светлую тему" : "Включить тёмную тему";
  }
  setTheme(root.dataset.theme === "dark");
  let targetDark = root.dataset.theme === "dark";
  // Decode both embedded illustrations while the page is idle.
  const artReady = Promise.all(Array.from(document.querySelectorAll(".scenery img"),
    img => img.decode?.().catch(()=>{})));
  let pending = false;
  let running = null;
  function makeLayer() {
    const layer = document.createElement("div");
    layer.className = "theme-layer";
    layer.inert = true;
    layer.setAttribute("aria-hidden","true");
    const ribbon = document.createElement("div");
    ribbon.className = "ribbon";
    const old = document.createElement("div");
    old.className = "old-view";
    old.dataset.theme = root.dataset.theme;
    old.append(find(".scenery").cloneNode(true));
    ribbon.append(old);
    layer.append(ribbon);
    return {layer,ribbon,old};
  }
  // Paint the masked landscape behind the UI once before the first click.
  // This prepares the compositor without animating anything on page load.
  artReady.then(()=>{
    if (pending || running) return;
    const {layer} = makeLayer();
    layer.classList.add("preparing");
    document.body.append(layer);
    requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>layer.remove())));
  });
  function reveal() {
    pending = false;
    if (targetDark === (root.dataset.theme === "dark")) return;
    find(".preparing")?.remove();
    const {layer,ribbon,old} = makeLayer();
    const content = document.createElement("div");
    content.style.transform = "translateY("+(-window.scrollY)+"px)";
    content.append(find("header").cloneNode(true),find("main").cloneNode(true));
    content.querySelectorAll("[id]").forEach(node=>node.removeAttribute("id"));
    old.append(content);
    document.body.append(layer);
    setTheme(targetDark);

    function finish() {
      if (running?.layer !== layer) return;
      setTheme(targetDark);
      layer.remove();
      running = null;
    }
    running = {layer,finish};
    ribbon.addEventListener("animationend",event=>{
      if (event.target === ribbon) finish();
    });
    if (!ribbon.getAnimations().length) finish();
  }
  // Do not leave an obsolete copy over the list when the user starts typing or scrolling.
  document.addEventListener("input",()=>running?.finish());
  window.addEventListener("scroll",()=>running?.finish(),{passive:true});
  window.addEventListener("resize",()=>running?.finish());
  document.addEventListener("click",event=>{
    if (!theme.contains(event.target)) running?.finish();
  },true);
  theme.onclick = () => {
    targetDark = !targetDark;
    save(themeKey,targetDark ? "dark" : "light");
    if (running) {
      const effects = running.layer.getAnimations({subtree:true});
      if (!effects.length) running.finish();
      else effects.forEach(effect=>effect.reverse());
    } else if (!pending) {
      pending = true;
      artReady.then(reveal);
    }
  };
  const narrow = matchMedia("(max-width: 399px)");
  const dateFormat = weekday => new Intl.DateTimeFormat("ru-RU",{weekday,month:"long",day:"numeric"});
  const fullDate = dateFormat("long"), shortDate = dateFormat("short");
  function today() {
    const now = new Date();
    const str = (narrow.matches ? shortDate : fullDate).format(now);
    const date = find("time");
    date.textContent = str[0].toUpperCase()+str.slice(1);
    date.dateTime = [now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
  }
  today();
  narrow.addEventListener("change",today);
  setInterval(today,60000);
  document.addEventListener("visibilitychange",today);

  function progress(animate = false) {
    const done = tasks.filter(t=>t.done).length;
    const total = tasks.length;
    const rate = total ? done/total : 0;
    const percent = done === total || !total ? rate*100 : Math.min(99,Math.round(rate*100));
    find("#counter bdi").textContent = done+" из "+total;
    find("#percent").textContent = percent+"%";
    bar.setAttribute("aria-valuenow",String(percent));
    bar.classList.toggle("animate",animate);
    bar.firstElementChild.style.transform = "scaleX("+rate+")";
    find(".empty").hidden = readOnly || total !== 0;
    list.hidden = total === 0;
  }
  function commit(message, animate = false) {
    save(tasksKey,JSON.stringify(tasks));
    progress(animate);
    status.textContent = message+". "+find("#counter").textContent;
  }
  function priority(button, value) {
    button.setAttribute("aria-pressed",String(value));
    button.title = value ? "Снять приоритет" : "Сделать приоритетной";
    find("use",button).setAttribute("href",value ? "#i-star-fill" : "#i-star");
  }
  star.onclick = () => priority(star,star.getAttribute("aria-pressed") !== "true");

  function valid(field, error) {
    const ok = !readOnly && Boolean(field.value.trim()) && field.value.length <= maxTitle;
    error.hidden = ok;
    field.setAttribute("aria-invalid",String(!ok));
    if (!ok) field.focus();
    return ok;
  }
  function edit(task, row) {
    const form = find("#editor").content.firstElementChild.cloneNode(true);
    const box = find("textarea",form);
    const error = find(".error",form);
    box.value = task.text;
    const label = find("label",row);
    const actions = find(".actions",row);
    label.hidden = actions.hidden = true;
    row.append(form);
    function close() {
      form.remove();
      label.hidden = actions.hidden = false;
      find(".edit",actions).focus();
    }
    function fit() {
      box.style.height = "auto";
      box.style.height = box.scrollHeight+2+"px";
    }
    box.oninput = () => {
      fit();
      if (!error.hidden) valid(box,error);
    };
    box.onkeydown = event => {
      if (event.isComposing) return;
      if (event.key === "Escape") close();
      if (event.key === "Enter") {
        event.preventDefault();
        form.requestSubmit();
      }
    };
    find(".cancel",form).onclick = close;
    form.onsubmit = event => {
      event.preventDefault();
      if (!valid(box,error)) return;
      task.text = box.value.trim();
      find(".title",row).textContent = task.text;
      close();
      commit("Задача изменена");
    };
    fit();
    box.focus();
    box.select();
  }
  function makeRow(task) {
    const row = find("#row").content.firstElementChild.cloneNode(true);
    const pin = find(".star",row);
    const check = find("input",row);
    rows.set(task,row);
    find(".title",row).textContent = task.text;
    check.checked = task.done;
    priority(pin,task.priority);
    check.onchange = () => {
      task.done = check.checked;
      row.classList.toggle("finishing",task.done);
      commit(task.done ? "Задача выполнена" : "Задача снова в работе",true);
    };
    row.onanimationend = event => {
      if (event.animationName === "strike") row.classList.remove("finishing");
    };
    pin.onclick = () => {
      task.priority = !task.priority;
      priority(pin,task.priority);
      tasks.splice(tasks.indexOf(task),1);
      insert(task,row);
      pin.focus({preventScroll:true});
      commit(task.priority ? "Задача в приоритете" : "Приоритет снят");
    };
    find(".edit",row).onclick = () => edit(task,row);
    find(".delete",row).onclick = () => {
      const next = row.nextElementSibling || row.previousElementSibling;
      const keyboard = find(".delete",row).matches(":focus-visible");
      tasks.splice(tasks.indexOf(task),1);
      rows.delete(task);
      row.remove();
      commit("Задача удалена");
      if (keyboard) (next && find("input,textarea",next) || input).focus();
    };
    return row;
  }
  // Keep the priority group first. Checking a task never moves it under the pointer.
  function insert(task,row) {
    const firstRegular = tasks.findIndex(t=>!t.priority);
    const index = task.priority ? 0 : firstRegular < 0 ? tasks.length : firstRegular;
    list.insertBefore(row,rows.get(tasks[index]) || null);
    tasks.splice(index,0,task);
  }
  input.oninput = () => {
    if (!find("#invalid").hidden) valid(input,find("#invalid"));
  };
  create.onsubmit = event => {
    event.preventDefault();
    if (!valid(input,find("#invalid"))) return;
    const task = {text:input.value.trim(),priority:star.getAttribute("aria-pressed") === "true",done:false};
    insert(task,makeRow(task));
    input.value = "";
    priority(star,false);
    commit("Задача добавлена");
    input.focus();
  };
  for (const task of tasks) list.append(makeRow(task));
  progress();
})();
