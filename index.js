require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  REST,
  Routes,
  EmbedBuilder
} = require("discord.js");

// ===== DATABASE =====
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(path.join(__dirname, 'mongolbot.db'));
db.exec(`CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  wallet INTEGER NOT NULL DEFAULT 0,
  bank INTEGER NOT NULL DEFAULT 0,
  daily_at INTEGER NOT NULL DEFAULT 0,
  last_work INTEGER NOT NULL DEFAULT 0
)`);

function getUser(id) {
  db.prepare('INSERT OR IGNORE INTO users (user_id) VALUES (?)').run(id);
  return db.prepare('SELECT * FROM users WHERE user_id = ?').get(id);
}


// ===== CASINO =====
const attachCasino = (() => {
const path = require('path');
const { AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');

const NAME = 'МИНИЙ CASINO'; // өөрийн нэрээр солино
const PREFIX = '.';
const LOAN_MAX = 200000, FEE = 0.05;
const ROWS = 4, COLS = 5, MINES = 3;
GlobalFonts.registerFromPath(path.join(__dirname, 'DejaVuSans-Bold.ttf'), 'card');

// ---------- мөнгө: таны database-ийн wallet ----------
db.exec('CREATE TABLE IF NOT EXISTS casino_debt (user_id TEXT PRIMARY KEY, debt INTEGER NOT NULL DEFAULT 0)');
const user = (id) => ({
  get bal() { return Number(getUser(id).wallet); },
  set bal(v) { getUser(id); db.prepare('UPDATE users SET wallet = ? WHERE user_id = ?').run(v, id); },
  get debt() { return Number(db.prepare('SELECT debt FROM casino_debt WHERE user_id = ?').get(id)?.debt ?? 0); },
  set debt(v) {
    db.prepare('INSERT INTO casino_debt (user_id, debt) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET debt = excluded.debt').run(id, v);
  },
});
const num = (n) => n.toLocaleString('en-US');

// ---------- зураг ----------
// DRAW-START
function box(c, x, y, w, h, r, color) {
  c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
}
function text(c, s, x, y, size, color, align = 'left') {
  c.font = `${size}px card`; c.fillStyle = color; c.textAlign = align;
  c.textBaseline = 'middle'; c.fillText(s, x, y);
}
function base(c, h, title, who) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1e1034'); g.addColorStop(1, '#0c0a16');
  c.fillStyle = g; c.fillRect(0, 0, 900, h);
  c.strokeStyle = '#a06eff'; c.lineWidth = 4;
  c.beginPath(); c.roundRect(10, 10, 880, h - 20, 28); c.stroke();
  text(c, NAME, 45, 50, 24, '#b48cff');
  text(c, title, 45, 95, 46, '#fff');
  text(c, who.slice(0, 22), 855, 52, 24, '#aaaabe', 'right');
}
function drawCard(c, h, title, who, big, lines) {
  base(c, h, title, who);
  text(c, big, 45, 195, 80, '#ffc846');
  lines.forEach((line, i) => {
    const y = 265 + 65 * i;
    box(c, 35, y, 830, 52, 12, '#2a1e46');
    text(c, line, 55, y + 27, 26, '#e1e1eb');
  });
}
function multiplier(opened) {
  if (!opened) return 1;
  let m = 1;
  for (let i = 0; i < opened; i++) m *= (ROWS * COLS - i) / (ROWS * COLS - MINES - i);
  return Math.round(m * 97) / 100;
}
function drawBoard(c, who, bet, mines, opened, state, bal) {
  base(c, 900, 'MINES', who);
  for (let i = 0; i < ROWS * COLS; i++) {
    const x = 135 + (i % COLS) * 128, y = 150 + Math.floor(i / COLS) * 128;
    const mine = mines.has(i) && state !== 'play';
    const gem = opened.has(i) && !mines.has(i);
    box(c, x, y, 116, 116, 18, mine ? '#6e2337' : gem ? '#1e5f55' : '#2d214e');
    const cx = x + 58, cy = y + 58;
    if (mine) {
      c.beginPath(); c.arc(cx, cy, 21, 0, Math.PI * 2);
      c.fillStyle = '#140f1e'; c.fill();
      c.strokeStyle = '#ff5064'; c.lineWidth = 6; c.stroke();
    } else if (gem) {
      c.beginPath(); c.moveTo(cx, cy - 32); c.lineTo(cx + 30, cy - 6);
      c.lineTo(cx, cy + 34); c.lineTo(cx - 30, cy - 6); c.closePath();
      c.fillStyle = '#82ebff'; c.fill();
    } else {
      text(c, String(i + 1), cx, cy, 28, '#8273af', 'center');
    }
  }
  const m = multiplier([...opened].filter((i) => !mines.has(i)).length);
  text(c, `MINES: ${MINES}`, 45, 685, 24, '#aaaabe');
  text(c, `x${m}`, 855, 685, 32, '#ffc846', 'right');
  const [label, color] = { play: ['ТОГЛОЖ БАЙНА', '#fff'], lose: ['ХОЖИГДЛОО', '#ff5a6e'], win: ['ХОЖЛОО', '#5ae696'] }[state];
  text(c, label, 450, 738, 46, color, 'center');
  const result = state === 'lose' ? -bet : Math.floor(bet * m) - bet;
  [['БООЦОО', bet], ['ҮР ДҮН', result], ['ҮЛДЭГДЭЛ', bal]].forEach(([l, v], i) => {
    const x = 35 + i * 282;
    box(c, x, 785, 266, 85, 14, '#2a1e46');
    text(c, l, x + 133, 808, 20, '#aaaabe', 'center');
    text(c, num(v), x + 133, 843, 28, '#fff', 'center');
  });
}
// DRAW-END

function file(height, draw) {
  const canvas = createCanvas(900, height);
  draw(canvas.getContext('2d'));
  return new AttachmentBuilder(canvas.toBuffer('image/png'), { name: 'card.png' });
}
const sendCard = (msg, title, big, lines) => {
  const h = 280 + 65 * lines.length;
  return msg.channel.send({ files: [file(h, (c) => drawCard(c, h, title, msg.author.username, big, lines))] });
};

// ---------- Mines ----------
const playing = new Set();

async function mines(msg, bet) {
  const id = msg.author.id, u = user(id);
  if (playing.has(id)) return msg.reply('Өмнөх тоглоомоо дуусга.');
  const amount = bet === 'all' ? u.bal : /^\d+$/.test(bet ?? '') ? Number(bet) : 0;
  if (amount <= 0 || amount > u.bal) return msg.reply('Бооцоо буруу эсвэл үлдэгдэл хүрэхгүй.');
  u.bal -= amount; playing.add(id);

  const bombs = new Set(), opened = new Set();
  while (bombs.size < MINES) bombs.add(Math.floor(Math.random() * ROWS * COLS));
  let done = false;

  const buttons = () => {
    const rows = [];
    for (let r = 0; r < ROWS; r++) {
      const row = new ActionRowBuilder();
      for (let col = 0; col < COLS; col++) {
        const i = r * COLS + col;
        row.addComponents(new ButtonBuilder().setCustomId(`m${i}`).setLabel(String(i + 1))
          .setStyle(ButtonStyle.Secondary).setDisabled(done || opened.has(i)));
      }
      rows.push(row);
    }
    rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('cash')
      .setLabel('Мөнгөө авах').setStyle(ButtonStyle.Success).setDisabled(done)));
    return rows;
  };
  const view = (state) => ({
    files: [file(900, (c) => drawBoard(c, msg.author.username, amount, bombs, opened, state, u.bal))],
    components: buttons(),
  });
  const finish = (won) => {
    done = true; playing.delete(id);
    if (won) { u.bal += Math.floor(amount * multiplier(opened.size)); }
  };

  let sent;
  try {
    sent = await msg.channel.send(view('play'));
  } catch (e) {
    playing.delete(id); u.bal += amount;
    throw e;
  }
  const collector = sent.createMessageComponentCollector({ idle: 120000 });
  collector.on('collect', async (it) => {
    try {
      if (it.user.id !== id) return await it.reply({ content: 'Энэ таны тоглоом биш.', flags: MessageFlags.Ephemeral });
      if (done) return;
      let state = 'play';
      if (it.customId === 'cash') {
        if (!opened.size) return await it.reply({ content: 'Эхлээд нэг нүд нээ.', flags: MessageFlags.Ephemeral });
        finish(true); state = 'win';
      } else {
        const i = Number(it.customId.slice(1));
        if (opened.has(i)) return await it.deferUpdate();
        opened.add(i);
        if (bombs.has(i)) { finish(false); state = 'lose'; }
        else if (opened.size === ROWS * COLS - MINES) { finish(true); state = 'win'; }
      }
      await it.update({ ...view(state), attachments: [] });
      if (done) collector.stop();
    } catch (e) { console.error(e); }
  });
  collector.on('end', () => {
    if (done) return;
    finish(true); // нээгээгүй бол бооцоо буцна
    sent.edit({ components: buttons() }).catch(console.error);
  });
}

// ---------- Slot, Blackjack, Level ----------
db.exec('CREATE TABLE IF NOT EXISTS casino_xp (user_id TEXT PRIMARY KEY, xp INTEGER NOT NULL DEFAULT 0)');
const xpOf = (id) => Number(db.prepare('SELECT xp FROM casino_xp WHERE user_id = ?').get(id)?.xp ?? 0);
const levelOf = (xp) => Math.floor(Math.sqrt(xp / 100));
const lastXp = new Map();

async function gainXp(msg) {
  const id = msg.author.id;
  if (Date.now() - (lastXp.get(id) ?? 0) < 60000) return; // минутад 1 удаа
  lastXp.set(id, Date.now());
  const before = xpOf(id), after = before + 15 + Math.floor(Math.random() * 11);
  db.prepare('INSERT INTO casino_xp (user_id, xp) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET xp = excluded.xp').run(id, after);
  if (levelOf(after) > levelOf(before)) await msg.channel.send(`🎉 ${msg.author.username} **${levelOf(after)}** level хүрлээ!`);
}

// бооцоог шалгаад wallet-аас хасна. Болохгүй бол null
async function takeBet(msg, bet) {
  const u = user(msg.author.id);
  if (playing.has(msg.author.id)) { await msg.reply('Өмнөх тоглоомоо дуусга.'); return null; }
  const amount = bet === 'all' ? u.bal : /^\d+$/.test(bet ?? '') ? Number(bet) : 0;
  if (amount <= 0 || amount > u.bal) { await msg.reply('Бооцоо буруу эсвэл үлдэгдэл хүрэхгүй.'); return null; }
  u.bal -= amount;
  return amount;
}

const SYMBOLS = ['7', '★', '♦', '♣', '♥'];
async function slot(msg, bet) {
  const amount = await takeBet(msg, bet);
  if (amount === null) return;
  const r = [0, 1, 2].map(() => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]);
  const same = new Set(r).size;
  const mult = same === 1 ? (r[0] === '7' ? 15 : 8) : same === 2 ? 1.2 : 0;
  const win = Math.floor(amount * mult), u = user(msg.author.id);
  u.bal += win;
  await msg.channel.send({ files: [file(520, (c) => {
    base(c, 520, 'SLOT', msg.author.username);
    r.forEach((sym, i) => {
      box(c, 90 + i * 250, 145, 220, 200, 20, '#2d214e');
      text(c, sym, 200 + i * 250, 248, 110, sym === '7' ? '#ffc846' : '#82ebff', 'center');
    });
    const diff = win - amount;
    text(c, `${diff >= 0 ? '+' : ''}${num(diff)}₮`, 450, 400, 54, diff >= 0 ? '#5ae696' : '#ff5a6e', 'center');
    text(c, `Бооцоо: ${num(amount)}   Үлдэгдэл: ${num(u.bal)}`, 450, 465, 26, '#aaaabe', 'center');
  })] });
}

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];
const draw = () => [RANKS[Math.floor(Math.random() * 13)], SUITS[Math.floor(Math.random() * 4)]];
function score(hand) {
  let total = 0, aces = 0;
  for (const [r] of hand) {
    if (r === 'A') { aces++; total += 11; } else total += Math.min(Number(r) || 10, 10);
  }
  while (total > 21 && aces--) total -= 10;
  return total;
}

async function blackjack(msg, bet) {
  const id = msg.author.id;
  const amount = await takeBet(msg, bet);
  if (amount === null) return;
  playing.add(id);
  const mine = [draw(), draw()], dealer = [draw(), draw()];
  let done = false, result = 'Hit эсвэл Stand', color = '#fff';

  const finish = () => {
    done = true; playing.delete(id);
    const p = score(mine);
    const natural = p === 21 && mine.length === 2;
    const dNatural = score(dealer) === 21 && dealer.length === 2;
    if (p <= 21 && !natural && !dNatural) while (score(dealer) < 17) dealer.push(draw());
    const d = score(dealer);
    let pay = 0;
    if (p > 21) { result = 'ХЭТЭРЛЭЭ'; }
    else if (natural && !dNatural) { result = 'BLACKJACK!'; pay = Math.floor(amount * 2.5); }
    else if (dNatural && !natural) { result = 'ХОЖИГДЛОО'; }
    else if (d > 21 || p > d) { result = 'ХОЖЛОО'; pay = amount * 2; }
    else if (p === d) { result = 'ТЭНЦЛЭЭ'; pay = amount; }
    else { result = 'ХОЖИГДЛОО'; }
    color = pay > amount ? '#5ae696' : pay === amount ? '#ffc846' : '#ff5a6e';
    user(id).bal += pay;
  };
  const hand = (c, cards, y, hidden) => cards.forEach(([r, s], i) => {
    const x = 45 + i * Math.min(120, 700 / Math.max(cards.length - 1, 1));
    const hide = hidden && i === 1;
    box(c, x, y, 105, 145, 12, hide ? '#503c8c' : '#f5f5fa');
    text(c, hide ? '?' : r + s, x + 52, y + 73, 42, hide ? '#fff' : (s === '♥' || s === '♦') ? '#d2283c' : '#15101e', 'center');
  });
  const view = () => ({
    files: [file(700, (c) => {
      base(c, 700, 'BLACKJACK', msg.author.username);
      text(c, `Дилер: ${done ? score(dealer) : '?'}`, 45, 150, 28, '#aaaabe');
      hand(c, dealer, 175, !done);
      text(c, `Та: ${score(mine)}`, 45, 355, 28, '#aaaabe');
      hand(c, mine, 380, false);
      text(c, result, 450, 580, 46, color, 'center');
      text(c, `Бооцоо: ${num(amount)}   Үлдэгдэл: ${num(user(id).bal)}`, 450, 645, 26, '#aaaabe', 'center');
    })],
    components: done ? [] : [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('hit').setLabel('Hit').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('stand').setLabel('Stand').setStyle(ButtonStyle.Success))],
  });

  if (score(mine) === 21) finish();
  let sent;
  try {
    sent = await msg.channel.send(view());
  } catch (e) {
    if (!done) { playing.delete(id); user(id).bal += amount; }
    throw e;
  }
  if (done) return;
  const collector = sent.createMessageComponentCollector({ idle: 120000 });
  collector.on('collect', async (it) => {
    try {
      if (it.user.id !== id) return await it.reply({ content: 'Энэ таны тоглоом биш.', flags: MessageFlags.Ephemeral });
      if (done) return;
      if (it.customId === 'hit') { mine.push(draw()); if (score(mine) >= 21) finish(); }
      else finish();
      await it.update({ ...view(), attachments: [] });
      if (done) collector.stop();
    } catch (e) { console.error(e); }
  });
  collector.on('end', () => {
    if (done) return;
    finish(); // хугацаа дуусвал Stand
    sent.edit({ ...view(), attachments: [] }).catch(console.error);
  });
}

// ---------- command ----------
return (client) => {
  client.on('messageCreate', async (msg) => {
    if (msg.author.bot) return;
    if (!msg.content.startsWith(PREFIX)) return gainXp(msg).catch(console.error);
    const [cmd, arg] = msg.content.slice(PREFIX.length).trim().split(/\s+/);
    const u = () => user(msg.author.id);
    try {
      if (cmd === 'bal' || cmd === 'balance') {
        await sendCard(msg, 'ДАНС', num(u().bal), [`Өр: ${num(u().debt)}`]);
      } else if (cmd === 'loan') {
        const amount = /^\d+$/.test(arg ?? '') ? Number(arg) : 0;
        const fee = Math.floor(amount * FEE);
        if (!amount || u().debt + amount + fee > LOAN_MAX) return await msg.reply(`Жишээ: .loan 10000 (өрийн дээд хэмжээ ${num(LOAN_MAX)})`);
        u().bal += amount; u().debt += amount + fee;
        await sendCard(msg, 'ЗЭЭЛ АВЛАА', `+${num(amount)}`, [`Шимтгэл (5%): ${num(fee)}`,
          `Нийт өр: ${num(u().debt)} / ${num(LOAN_MAX)}`, `Үлдэгдэл: ${num(u().bal)}`, 'Төлөхдөө .repay командыг ашигла.']);
      } else if (cmd === 'repay') {
        const pay = Math.min(u().bal, u().debt);
        if (pay <= 0) return await msg.reply('Төлөх өр эсвэл мөнгө алга.');
        u().bal -= pay; u().debt -= pay;
        await sendCard(msg, 'ӨР ТӨЛЛӨӨ', `-${num(pay)}`, [`Үлдсэн өр: ${num(u().debt)}`, `Үлдэгдэл: ${num(u().bal)}`]);
      } else if (cmd === 'lb') {
        const top = db.prepare('SELECT user_id, wallet FROM users ORDER BY wallet DESC LIMIT 10').all();
        const lines = await Promise.all(top.map(async (r, i) => {
          const name = await client.users.fetch(r.user_id).then((x) => x.username).catch(() => 'Тодорхойгүй');
          return `${i + 1}. ${name.slice(0, 22)}  -  ${num(Number(r.wallet))}₮`;
        }));
        await sendCard(msg, 'ШИЛДЭГ БАЯЧУУД', `ТОП ${lines.length}`, lines);
      } else if (cmd === 'pay') {
        const target = msg.mentions.users.first();
        const amount = /^\d+$/.test(msg.content.trim().split(/\s+/)[2] ?? '') ? Number(msg.content.trim().split(/\s+/)[2]) : 0;
        if (!target || target.bot || target.id === msg.author.id || !amount) return await msg.reply('Жишээ: .pay @нэр 1000');
        if (u().debt > 0) return await msg.reply('Эхлээд өрөө төл (.repay).');
        if (amount > u().bal) return await msg.reply('Үлдэгдэл хүрэхгүй.');
        u().bal -= amount; user(target.id).bal += amount;
        await sendCard(msg, 'ШИЛЖҮҮЛЭГ', `-${num(amount)}`, [`Хүлээн авагч: ${target.username}`, `Үлдэгдэл: ${num(u().bal)}`]);
      } else if (cmd === 'level') {
        const xp = xpOf(msg.author.id), lv = levelOf(xp);
        await sendCard(msg, 'LEVEL', `LV ${lv}`, [`XP: ${num(xp)} / ${num((lv + 1) ** 2 * 100)}`]);
      } else if (cmd === 'slot') {
        await slot(msg, arg);
      } else if (cmd === 'bj') {
        await blackjack(msg, arg);
      } else if (cmd === 'mine') {
        await mines(msg, arg);
      }
    } catch (e) { console.error(e); }
  });
};
})();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

attachCasino(client); // .bal .loan .repay .mine

const commands = [
  new SlashCommandBuilder().setName("ping").setDescription("Bot шалгах"),
  new SlashCommandBuilder().setName("help").setDescription("Командууд харах"),
  new SlashCommandBuilder().setName("balance").setDescription("Дансаа шалгах"),
  new SlashCommandBuilder().setName("daily").setDescription("Өдөр тутмын 5000₮ авах"),
  new SlashCommandBuilder().setName("work").setDescription("Ажил хийж мөнгө олох"),
  new SlashCommandBuilder().setName("coinflip").setDescription("Үнэгүй зоос шидэх"),
  new SlashCommandBuilder().setName("dice").setDescription("Үнэгүй шоо орхих")
].map(c => c.toJSON());

const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);

client.once("ready", async () => {
  console.log(`${client.user.tag} online!`);

  try {
    await rest.put(
      Routes.applicationGuildCommands(
        process.env.CLIENT_ID,
        process.env.GUILD_ID
      ),
      { body: commands }
    );

    console.log("Commands registered!");
  } catch (error) {
    console.error("Command registration error:", error);
  }
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const userId = interaction.user.id;
  const user = getUser(userId);

  const embed = (title, description) =>
    new EmbedBuilder()
      .setColor(0x2471A3)
      .setTitle(title)
      .setDescription(description)
      .setFooter({ text: "MongolBot • Modern Mongolia" })
      .setTimestamp();

  try {
    switch (interaction.commandName) {
      case "ping":
        return interaction.reply({
          embeds: [embed("🏓 Pong!", `Latency: ${client.ws.ping}ms`)]
        });

      case "help":
        return interaction.reply({
          embeds: [embed("📚 MongolBot Commands",
            "/ping\n/help\n/balance\n/daily\n/work\n/coinflip\n/dice"
          )]
        });

      case "balance":
        return interaction.reply({
          embeds: [embed("💰 Таны данс",
            `Wallet: **${user.wallet.toLocaleString()}₮**\nBank: **${user.bank.toLocaleString()}₮**`
          )]
        });

      case "daily": {
        const now = Date.now();
        const cooldown = 86400000;

        if (now - user.daily_at < cooldown) {
          const hours = Math.ceil((cooldown - (now - user.daily_at)) / 3600000);
          return interaction.reply({
            content: `⏳ ${hours} цагийн дараа дахин аваарай.`,
            ephemeral: true
          });
        }

        db.prepare(
          "UPDATE users SET wallet = wallet + 5000, daily_at = ? WHERE user_id = ?"
        ).run(now, userId);

        return interaction.reply({
          embeds: [embed("🎁 Daily Reward", "Та **5,000₮** авлаа!")]
        });
      }

      case "work": {
        const now = Date.now();

        if (now - user.last_work < 3600000) {
          return interaction.reply({
            content: "⏳ Дараагийн ажил хүртэл түр хүлээнэ үү.",
            ephemeral: true
          });
        }

        const reward = Math.floor(Math.random() * 2001) + 1000;

        db.prepare(
          "UPDATE users SET wallet = wallet + ?, last_work = ? WHERE user_id = ?"
        ).run(reward, now, userId);

        return interaction.reply({
          embeds: [embed("💼 Ажил амжилттай!", `Та **${reward}₮** оллоо!`)]
        });
      }

      case "coinflip": {
        const result = Math.random() < 0.5 ? "Сүлд" : "Тоо";

        return interaction.reply({
          embeds: [embed("🪙 Coin Flip", `Үр дүн: **${result}**`)]
        });
      }

      case "dice": {
        const result = Math.floor(Math.random() * 6) + 1;

        return interaction.reply({
          embeds: [embed("🎲 Dice", `Таны шоо: **${result}**`)]
        });
      }
    }
  } catch (error) {
    console.error(error);

    if (interaction.replied || interaction.deferred) {
      return interaction.followUp({
        content: "❌ Алдаа гарлаа.",
        ephemeral: true
      });
    }

    return interaction.reply({
      content: "❌ Алдаа гарлаа.",
      ephemeral: true
    });
  }
});

client.login(process.env.TOKEN);
