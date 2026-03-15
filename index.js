const chrono = require("chrono-node");
require('dotenv').config();
const { Telegraf } = require('telegraf');
const sqlite3 = require('sqlite3').verbose();

const bot = new Telegraf(process.env.BOT_TOKEN);
const db = new sqlite3.Database('./data.db');

const ADMIN_ID = process.env.ADMIN_ID;


// --------------------
// DATABASE SETUP
// --------------------

db.serialize(() => {

  db.run(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      task TEXT,
      deadline DATETIME,
      status TEXT DEFAULT 'pending'
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      content TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

});

console.log("system ready.");


// --------------------
// COMMAND LIST
// --------------------

function getCommandList() {
  return `
system ready.

TASKS
add task <task> by <date time>

examples:
add task finish report by tomorrow 5pm
add task write sns file by 2pm 26 march

show tasks
today
done <id>
delete task <id>

NOTES
note: <text>
show notes
delete note <id>
`.trim();
}


// --------------------
// DATE FORMATTER
// --------------------

function formatDate(dateString) {

  const date = new Date(dateString);

  let hours = date.getHours();
  const minutes = date.getMinutes();
  const ampm = hours >= 12 ? "pm" : "am";

  hours = hours % 12;
  hours = hours ? hours : 12;

  let time;

  if (minutes === 0) {
    time = `${hours} ${ampm}`;
  } else {
    time = `${hours}:${minutes.toString().padStart(2, "0")} ${ampm}`;
  }

  const options = { day: "numeric", month: "long" };
  const datePart = date.toLocaleDateString("en-US", options).toLowerCase();

  return `${time}, ${datePart}`;
}


// --------------------
// TASK FORMATTER
// --------------------

function formatTasks(rows) {

  if (!rows.length) {

    const messages = [
      "nothing on your plate. powerful.",
      "no tasks. suspiciously organized.",
      "clean slate. enjoy the calm.",
      "no tasks right now. the system approves.",
      "you're free. use this power wisely.",
      "nothing pending. impressive.",
      "empty task list. rare moment."
    ];

    return messages[Math.floor(Math.random() * messages.length)];
  }

  const now = new Date();
  const today = [];
  const upcoming = [];

  rows.forEach(row => {

    if (row.deadline) {

      const diff = new Date(row.deadline) - now;

      if (diff <= 24 * 60 * 60 * 1000) {
        today.push(row);
      } else {
        upcoming.push(row);
      }

    } else {
      upcoming.push(row);
    }

  });

  let output = "";

  if (today.length) {

    output += "⚡ TODAY\n";

    today.forEach(t => {
      output += `[${t.id}] ${t.task} by ${formatDate(t.deadline)}\n`;
    });

    output += "\n";
  }

  if (upcoming.length) {

    output += "📌 UPCOMING\n";

    upcoming.forEach(t => {
      output += `[${t.id}] ${t.task} by ${formatDate(t.deadline)}\n`;
    });

  }

  return output.trim();
}


// --------------------
// HELP COMMAND
// --------------------

bot.command('help', (ctx) => {
  ctx.reply(getCommandList());
});


// --------------------
// MESSAGE HANDLER
// --------------------

bot.on('text', (ctx) => {

  const userId = ctx.from.id;
  const text = ctx.message.text.trim();


  // --------------------
  // ADD TASK
  // --------------------

  if (text.startsWith("add task")) {

    const match = text.match(/add task (.+?) by (.+)/i);

    if (!match) {
      return ctx.reply("try: add task finish report by tomorrow 5pm");
    }

    const task = match[1];

    const parsedDate = chrono.parseDate(match[2]);

    if (!parsedDate) {
      return ctx.reply("couldn't read that date.");
    }

    db.run(
      `INSERT INTO tasks (user_id, task, deadline) VALUES (?, ?, ?)`,
      [userId, task, parsedDate.toISOString()],
      () => ctx.reply("got it. task added.")
    );

    return;
  }


  // --------------------
  // SHOW TASKS
  // --------------------

  if (text === "show tasks" || text === "today") {

    db.all(
      `SELECT * FROM tasks WHERE user_id = ? AND status = 'pending' ORDER BY deadline ASC`,
      [userId],
      (err, rows) => ctx.reply(formatTasks(rows))
    );

    return;
  }


  // --------------------
  // DONE TASK
  // --------------------

  if (text.startsWith("done")) {

    const id = text.split(" ")[1];

    db.run(
      `UPDATE tasks SET status = 'done' WHERE id = ? AND user_id = ?`,
      [id, userId],
      () => {

        const responses = [
          "nice. one less thing.",
          "done. efficient.",
          "good. moving forward.",
          "handled.",
          "clean work."
        ];

        ctx.reply(responses[Math.floor(Math.random() * responses.length)]);
      }
    );

    return;
  }


  // --------------------
  // DELETE TASK
  // --------------------

  if (text.startsWith("delete task")) {

    const id = text.split(" ")[2];

    db.run(
      `DELETE FROM tasks WHERE id = ? AND user_id = ?`,
      [id, userId],
      () => ctx.reply("gone.")
    );

    return;
  }


  // --------------------
  // ADD NOTE
  // --------------------

  if (text.startsWith("note:")) {

    const content = text.replace("note:", "").trim();

    db.run(
      `INSERT INTO notes (user_id, content) VALUES (?, ?)`,
      [userId, content],
      () => ctx.reply("noted.")
    );

    return;
  }


  // --------------------
  // SHOW NOTES
  // --------------------

  if (text === "show notes") {

    db.all(
      `SELECT * FROM notes WHERE user_id = ?`,
      [userId],
      (err, rows) => {

        if (!rows.length) return ctx.reply("no notes.");

        let output = "📝 NOTES\n";

        rows.forEach(n => {
          output += `[${n.id}] ${n.content}\n`;
        });

        ctx.reply(output.trim());
      }
    );

    return;
  }


  // --------------------
  // DELETE NOTE
  // --------------------

  if (text.startsWith("delete note")) {

    const id = text.split(" ")[2];

    db.run(
      `DELETE FROM notes WHERE id = ? AND user_id = ?`,
      [id, userId],
      () => ctx.reply("deleted.")
    );

    return;
  }


  ctx.reply("unknown command. try /help");

});


// --------------------
// START BOT
// --------------------

bot.launch().then(() => {

  console.log("bot running...");

  if (ADMIN_ID) {
    bot.telegram.sendMessage(ADMIN_ID, getCommandList());
  }

});