/* rom.js — таблицы ПЗУ микросхем.
 *
 * Руками НЕ перепечатано ни одного числа: блоки вырезаются из
 * оригинального emulator.html как текст, байт в байт.
 * Скобки балансируются, строки учитываются — так вырезается
 * ровно один массив, даже если внутри есть вложенные.
 *
 * Использование:
 *   await MK61ROM_загрузить();         // fetch emulator.html + разбор
 *   new MK61(window.MK61ROM);          // передать в ядро
 */
(function (global) {
  "use strict";

  var ИМЕНА_МИКРОСХЕМ = ["ИР2_1", "ИР2_2", "ИК1302", "ИК1303", "ИК1306", "ВХ205"];
  var КЛЮЧ_КЭША = "mk61/rom/v1";

  /* Вырезает блок от "[" до парной "]" с учётом строк и вложенности. */
  function вырезать_блок(text, с_позиции) {
    var начало = text.indexOf("[", с_позиции);
    if (начало < 0) return null;
    var глубина = 0, кавычка = null, экран = false;
    for (var сч = начало; сч < text.length; сч++) {
      var с = text[сч];
      if (экран) { экран = false; continue; }
      if (с === "\\") { экран = true; continue; }
      if (кавычка) { if (с === кавычка) кавычка = null; continue; }
      if (с === '"' || с === "'" || с === "`") { кавычка = с; continue; }
      if (с === "[") глубина++;
      else if (с === "]") {
        глубина--;
        if (глубина === 0) return text.slice(начало, сч + 1);
      }
    }
    return null;
  }

  /* Ищет объявления вида "ИК1302.ПЗУ_команд = [ ... ]". */
  function найти_таблицы(text) {
    var шаблон = new RegExp(
      "\\b(" + ИМЕНА_МИКРОСХЕМ.join("|") + ")\\s*\\.\\s*([A-Za-zА-Яа-я_0-9]+)\\s*=\\s*\\[",
      "g"
    );
    var найдено = [], совпадение;
    while ((совпадение = шаблон.exec(text)) !== null) {
      var блок = вырезать_блок(text, совпадение.index);
      if (!блок) continue;
      var имя = совпадение[1] + "." + совпадение[2];
      if (найдено.some(function (т) { return т.имя === имя; })) continue;
      найдено.push({ имя: имя, код: имя + " = " + блок + ";" });
      шаблон.lastIndex = совпадение.index + блок.length;
    }
    return найдено;
  }

  /* Собирает исходник rom.js из найденных блоков. */
  function собрать(text) {
    var таблицы = найти_таблицы(text);
    if (таблицы.length === 0) {
      return { ошибка: "В файле не найдено ни одной таблицы ПЗУ", таблицы: [] };
    }
    var шапка =
      "/* Собрано из emulator.html автоматически. Не править руками. */\n" +
      "var MK61ROM = (function () {\n" +
      "  var ИР2_1 = {}, ИР2_2 = {}, ИК1302 = {}, ИК1303 = {}, ИК1306 = {}, ВХ205 = {};\n";
    var хвост =
      "\n  return { ИР2_1: ИР2_1, ИР2_2: ИР2_2, ИК1302: ИК1302, ИК1303: ИК1303, ИК1306: ИК1306, ВХ205: ВХ205 };\n" +
      "})();\n";
    var текст_файла = шапка + таблицы.map(function (т) { return "  " + т.код; }).join("\n") + хвост;

    var rom, сводка;
    try {
      rom = new Function("var MK61ROM = null;\n" + текст_файла + "\nreturn MK61ROM;")();
    } catch (ошибка) {
      return { ошибка: "Не удалось собрать ПЗУ: " + ошибка.message, таблицы: таблицы, текст: текст_файла };
    }
    сводка = таблицы.map(function (т) {
      var части = т.имя.split("."), знач = rom;
      for (var сч = 0; сч < части.length; сч++) знач = знач ? знач[части[сч]] : undefined;
      var размер = 0;
      if (Array.isArray(знач)) размер = знач.length;
      else if (знач && typeof знач === "object") размер = Object.keys(знач).length;
      return { имя: т.имя, размер: размер };
    });
    return { rom: rom, текст: текст_файла, таблицы: таблицы, сводка: сводка };
  }

  /* Достаёт ПЗУ: из памяти, из кэша или из оригинального файла. */
  async function загрузить(путь) {
    if (global.MK61ROM) return global.MK61ROM;

    var кэш = null;
    try { кэш = global.localStorage.getItem(КЛЮЧ_КЭША); } catch (е) { кэш = null; }
    if (кэш) {
      try {
        global.MK61ROM = new Function("var MK61ROM = null;\n" + кэш + "\nreturn MK61ROM;")();
        return global.MK61ROM;
      } catch (е) { /* кэш битый — читаем файл заново */ }
    }

    var ответ = await fetch(путь || "emulator.html");
    if (!ответ.ok) throw new Error("Не удалось прочитать " + (путь || "emulator.html") + ": " + ответ.status);
    var итог = собрать(await ответ.text());
    if (!итог.rom) throw new Error(итог.ошибка || "ПЗУ не найдено");

    try { global.localStorage.setItem(КЛЮЧ_КЭША, итог.текст); } catch (е) { /* места нет — не беда */ }
    global.MK61ROM = итог.rom;
    return итог.rom;
  }

  global.MK61ROM_собрать = собрать;
  global.MK61ROM_найти = найти_таблицы;
  global.MK61ROM_загрузить = загрузить;
})(typeof window !== "undefined" ? window : globalThis);
