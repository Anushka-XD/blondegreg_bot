require('dotenv').config();
const { Telegraf } = require('telegraf');
const sqlite3 = require('sqlite3').verbose();

const bot = new Telegraf(process.env.BOT_TOKEN);
const db = new sqlite3.Database('./data.db');

const ADMIN_ID = process.env.ADMIN_ID; // Put your telegram user id in .env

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
    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      description TEXT,
      amount REAL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS debts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      person TEXT,
      amount REAL,
      direction TEXT,
      status TEXT DEFAULT 'active'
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

console.log("System ready.");


// --------------------
// COMMAND LIST
// --------------------

function getCommandList() {
  return `
SYSTEM READY

TASKS
add task <task> by <YYYY-MM-DD HH:MM>
show tasks
today
done <id>
delete task <id>

EXPENSES
spent <amount> on <description>
show expenses
delete expense <id>

DEBTS
<name> owes me <amount>
i owe <name> <amount>
show debts
clear debt <id>

NOTES
note: <text>
show notes
delete note <id>
`.trim();
}


// --------------------
// FORMATTERS
// --------------------

function formatTasks(rows) {
  if (!rows.length) return "No pending tasks.";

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
    output += "TODAY (Urgent)\n";
    today.forEach(t => {
      output += `[${t.id}] ${t.task} — ${t.deadline}\n`;
    });
    output += "\n";
  }

  if (upcoming.length) {
    output += "UPCOMING\n";
    upcoming.forEach(t => {
      output += `[${t.id}] ${t.task} — ${t.deadline || "No deadline"}\n`;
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

  // ADD TASK
  if (text.startsWith("add task")) {
    const match = text.match(/add task (.+?) by (.+)/i);
    if (!match) return ctx.reply("Format: add task <task> by <YYYY-MM-DD HH:MM>");

    const task = match[1];
    const deadline = new Date(match[2]);

    if (isNaN(deadline)) return ctx.reply("Invalid date format.");

    db.run(
      `INSERT INTO tasks (user_id, task, deadline) VALUES (?, ?, ?)`,
      [userId, task, deadline.toISOString()],
      () => ctx.reply("Task added.")
    );
    return;
  }

  // SHOW TASKS
  if (text === "show tasks" || text === "today") {
    db.all(
      `SELECT * FROM tasks WHERE user_id = ? AND status = 'pending' ORDER BY deadline ASC`,
      [userId],
      (err, rows) => ctx.reply(formatTasks(rows))
    );
    return;
  }

  // DONE TASK
  if (text.startsWith("done")) {
    const id = text.split(" ")[1];
    db.run(
      `UPDATE tasks SET status = 'done' WHERE id = ? AND user_id = ?`,
      [id, userId],
      () => ctx.reply(`Task ${id} marked as done.`)
    );
    return;
  }

  // DELETE TASK
  if (text.startsWith("delete task")) {
    const id = text.split(" ")[2];
    db.run(
      `DELETE FROM tasks WHERE id = ? AND user_id = ?`,
      [id, userId],
      () => ctx.reply(`Task ${id} deleted.`)
    );
    return;
  }

  // ADD EXPENSE
  if (text.startsWith("spent")) {
    const match = text.match(/spent (\d+) on (.+)/i);
    if (!match) return ctx.reply("Format: spent <amount> on <description>");

    db.run(
      `INSERT INTO expenses (user_id, description, amount) VALUES (?, ?, ?)`,
      [userId, match[2], match[1]],
      () => ctx.reply(`EXPENSE RECORDED\n• ${match[2]} — ${match[1]}`)
    );
    return;
  }

  // SHOW EXPENSES
  if (text === "show expenses") {
    db.all(
      `SELECT * FROM expenses WHERE user_id = ?`,
      [userId],
      (err, rows) => {
        if (!rows.length) return ctx.reply("No expenses recorded.");

        let total = 0;
        let output = "EXPENSES\n";

        rows.forEach(e => {
          total += e.amount;
          output += `[${e.id}] ${e.description} — ${e.amount}\n`;
        });

        output += `\nTotal: ${total}`;
        ctx.reply(output);
      }
    );
    return;
  }

  // DELETE EXPENSE
  if (text.startsWith("delete expense")) {
    const id = text.split(" ")[2];
    db.run(
      `DELETE FROM expenses WHERE id = ? AND user_id = ?`,
      [id, userId],
      () => ctx.reply(`Expense ${id} deleted.`)
    );
    return;
  }

  // ADD DEBT (THEY OWE YOU)
  if (text.includes("owes me")) {
    const match = text.match(/(.+) owes me (\d+)/i);
    if (!match) return ctx.reply("Format: <name> owes me <amount>");

    db.run(
      `INSERT INTO debts (user_id, person, amount, direction) VALUES (?, ?, ?, ?)`,
      [userId, match[1], match[2], "they_owe"],
      () => ctx.reply(`DEBT RECORDED\n• ${match[1]} owes you — ${match[2]}`)
    );
    return;
  }

  // ADD DEBT (YOU OWE)
  if (text.startsWith("i owe")) {
    const match = text.match(/i owe (.+) (\d+)/i);
    if (!match) return ctx.reply("Format: i owe <name> <amount>");

    db.run(
      `INSERT INTO debts (user_id, person, amount, direction) VALUES (?, ?, ?, ?)`,
      [userId, match[1], match[2], "you_owe"],
      () => ctx.reply(`DEBT RECORDED\n• You owe ${match[1]} — ${match[2]}`)
    );
    return;
  }

  // SHOW DEBTS
  if (text === "show debts") {
    db.all(
      `SELECT * FROM debts WHERE user_id = ? AND status = 'active'`,
      [userId],
      (err, rows) => {
        if (!rows.length) return ctx.reply("No active debts.");

        let output = "THEY OWE YOU\n";
        rows.filter(d => d.direction === "they_owe")
          .forEach(d => output += `[${d.id}] ${d.person} — ${d.amount}\n`);

        output += "\nYOU OWE\n";
        rows.filter(d => d.direction === "you_owe")
          .forEach(d => output += `[${d.id}] ${d.person} — ${d.amount}\n`);

        ctx.reply(output.trim());
      }
    );
    return;
  }

  // CLEAR DEBT
  if (text.startsWith("clear debt")) {
    const id = text.split(" ")[2];
    db.run(
      `UPDATE debts SET status = 'cleared' WHERE id = ? AND user_id = ?`,
      [id, userId],
      () => ctx.reply(`Debt ${id} cleared.`)
    );
    return;
  }

  // ADD NOTE
  if (text.startsWith("note:")) {
    const content = text.replace("note:", "").trim();
    db.run(
      `INSERT INTO notes (user_id, content) VALUES (?, ?)`,
      [userId, content],
      () => ctx.reply("Note saved.")
    );
    return;
  }

  // SHOW NOTES
  if (text === "show notes") {
    db.all(
      `SELECT * FROM notes WHERE user_id = ?`,
      [userId],
      (err, rows) => {
        if (!rows.length) return ctx.reply("No notes.");

        let output = "NOTES\n";
        rows.forEach(n => output += `[${n.id}] ${n.content}\n`);
        ctx.reply(output.trim());
      }
    );
    return;
  }

  // DELETE NOTE
  if (text.startsWith("delete note")) {
    const id = text.split(" ")[2];
    db.run(
      `DELETE FROM notes WHERE id = ? AND user_id = ?`,
      [id, userId],
      () => ctx.reply(`Note ${id} deleted.`)
    );
    return;
  }

  ctx.reply("Unknown command. Type /help");
});


// --------------------
// START BOT
// --------------------

bot.launch().then(() => {
  console.log("Bot running...");
  if (ADMIN_ID) {
    bot.telegram.sendMessage(ADMIN_ID, getCommandList());
  }
});