require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  InteractionType
} = require('discord.js');
const cron = require('node-cron');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID || null;
if (!TOKEN || !CLIENT_ID) process.exit(1);

const DATA_PATH = path.join(__dirname, 'tasks.json');
function loadData() {
  if (!fs.existsSync(DATA_PATH)) fs.writeFileSync(DATA_PATH, JSON.stringify({}), 'utf8');
  return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8') || '{}');
}
function saveData(d) { fs.writeFileSync(DATA_PATH, JSON.stringify(d, null, 2), 'utf8'); }
const data = loadData();

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages],
  partials: ['CHANNEL']
});

const commands = [
  new SlashCommandBuilder().setName('add').setDescription('Add a task').addStringOption(o => o.setName('text').setDescription('Task').setRequired(true)),
  new SlashCommandBuilder().setName('edit').setDescription('Edit a task').addIntegerOption(o => o.setName('index').setDescription('Task number').setRequired(true)).addStringOption(o => o.setName('text').setDescription('New text').setRequired(true)),
  new SlashCommandBuilder().setName('delete').setDescription('Delete a task').addIntegerOption(o => o.setName('index').setDescription('Task number').setRequired(true)),
  new SlashCommandBuilder().setName('check').setDescription('Mark a task done').addIntegerOption(o => o.setName('index').setDescription('Task number').setRequired(true)),
  new SlashCommandBuilder().setName('uncheck').setDescription('Unmark a task').addIntegerOption(o => o.setName('index').setDescription('Task number').setRequired(true)),
  new SlashCommandBuilder().setName('today').setDescription('Show today\'s tasks'),
  new SlashCommandBuilder().setName('streak').setDescription('Check your current streak'),
  new SlashCommandBuilder().setName('stats').setDescription('View your productivity stats')
].map(c => c.toJSON());

(async () => {
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  if (GUILD_ID) await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
  else await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
})();

function ensureUser(uid) {
  if (!data[uid]) data[uid] = { tasks: [], streak: 0, lastToday: null, totalCompleted: 0, bestStreak: 0 };
  if (!Array.isArray(data[uid].tasks)) data[uid].tasks = [];
  if (typeof data[uid].streak !== 'number') data[uid].streak = 0;
  if (typeof data[uid].totalCompleted !== 'number') data[uid].totalCompleted = 0;
  if (typeof data[uid].bestStreak !== 'number') data[uid].bestStreak = 0;
  return data[uid];
}

function buildTaskContent(uid) {
  const entry = ensureUser(uid);
  const t = entry.tasks;
  const streak = entry.streak || 0;
  const completed = t.filter(x => x.checked).length;
  const total = t.length;
  
  if (!t || t.length === 0) {
    return `<@${uid}>'s tasks:\n**No tasks yet.** Hit the ➕ button below to add one!\n\n🔥 Streak: **${streak}** days`;
  }
  
  const list = t.map((x, i) => `${i + 1}. ${x.checked ? '✅' : '⬜'} ${x.text}`).join('\n');
  const progressBar = generateProgressBar(completed, total);
  
  return `<@${uid}>'s tasks:\n${list}\n\n${progressBar} **${completed}/${total}** completed\n🔥 Streak: **${streak}** days`;
}

function generateProgressBar(completed, total) {
  if (total === 0) return '▱▱▱▱▱▱▱▱▱▱';
  const percentage = completed / total;
  const filled = Math.round(percentage * 10);
  const empty = 10 - filled;
  return '▰'.repeat(filled) + '▱'.repeat(empty);
}

function buildManagementButtons(uid, hasSelection = false) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`add_${uid}`)
      .setLabel('➕ Add Task')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`checkall_${uid}`)
      .setLabel('✅ Check All')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`uncheckall_${uid}`)
      .setLabel('❌ Uncheck All')
      .setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`edit_${uid}`)
      .setLabel('✏️ Edit')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(!hasSelection),
    new ButtonBuilder()
      .setCustomId(`check_${uid}`)
      .setLabel('✓ Check')
      .setStyle(ButtonStyle.Success)
      .setDisabled(!hasSelection),
    new ButtonBuilder()
      .setCustomId(`uncheck_${uid}`)
      .setLabel('✗ Uncheck')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!hasSelection),
    new ButtonBuilder()
      .setCustomId(`delete_${uid}`)
      .setLabel('🗑️ Delete')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(!hasSelection)
  );

  return [row1, row2];
}

client.once('clientReady', () => {
  console.log(`Logged in as ${client.user.tag}`);

async function run9pmReminder() {
  console.log("Running 9PM reminder");

  for (const uid of Object.keys(data)) {
    const entry = data[uid];
    if (!entry || !entry.tasks || entry.tasks.length === 0) continue;

    try {
      const user = await client.users.fetch(uid);
      const completed = entry.tasks.filter(t => t.checked).length;
      const total = entry.tasks.length;
      const text = entry.tasks.map((t, i) => `${i + 1}. ${t.checked ? '✅' : '⬜'} ${t.text}`).join('\n');

      await user.send(
        `👀 **Evening check-in!**\n\n${text}\n\n**Progress:** ${completed}/${total} tasks done\n💪 Lock in twin, you got this!`
      );
    } catch (err) {
      console.log("9pm DM failed:", err.message);
    }
  }
}

async function run10amMotivation() {
  console.log("Running 10AM motivation");

  const motis = [
"New day, new drip — go do the thing 👊",
"Start small, finish big. You got this.",
"One step beats none. Make today count.",
"Little wins stack up. Win one today.",
"Today's the day. Lock in fr fr 💯",
"Main character energy. Go get it.",
"You vs you. Show up and win.",
"Momentum starts now. Let's ride 🚀",
"Small moves, big results. Execute.",
"Progress over perfection. Just start.",
"Built different starts with one task ⚡",
"Your future self is watching. Don't fumble.",
"Consistency is the cheat code. Use it.",
"Every pro was once a beginner. Begin.",
"You're one task away from leveling up.",
"Don't think, just do. Action mode activated.",
"The grind don't stop. Neither do you.",
"Make today jealous of yesterday 💪",
"Success is just reps. Do your set.",
"No excuses, just results. Let's work.",
"Your goals miss you. Go say hi.",
"Legendary starts with ordinary steps 🔥",
"Winners do what losers won't. Be different.",
"The comeback starts with one task.",
"You're capable of more. Prove it today.",
"Doubt kills more dreams than failure ever will.",
"Show yourself what you're made of.",
"One percent better. That's the mission.",
"The best project you'll work on is you.",
"Turn the pain into fuel. Burn bright ⚡",
"Good vibes only after you earn them. Work.",
"Your competition is working. You should be too.",
"Stop waiting for perfect. Start now.",
"Excuses or results. Pick one today.",
"Rest when you're proud. Today ain't that day.",
"Every task completed is self-respect earned 💯",
"You didn't come this far to quit now.",
"Average is easy. Choose extraordinary.",
"Do it scared. Do it tired. Just do it.",
"Your potential called. Said stop ignoring it.",
"Make moves, not excuses. Period.",
"Success loves speed. Get moving 🚀",
"Be the person you needed yesterday.",
"Greatness is built in boring moments like this.",
"You're either growing or dying. Grow today.",
"Don't let today be a copy of yesterday.",
"Your breakthrough is disguised as work. Do it.",
"Champions are made when nobody's watching 👊",
"The hard days build the best you.",
"Stop overthinking. Start overworking your list.",
"Mediocre is a choice. Choose different.",
"You've got 24 hours. Make them legendary.",
"Sacrifice now, flex later. Get to it.",
"Your goals are begging for action. Feed them.",
"Skill is just consistency in disguise ⚡",
"Nothing changes if nothing changes. Move.",
"Stop scrolling. Start building. Simple.",
"Today's effort is tomorrow's flex 💪",
"You're not stuck. You're just not moving.",
"Successful people do daily what others do occasionally.",
"Your future depends on what you do today.",
"Make yourself proud. That hits different.",
"The only bad workout is the one you skip.",
"Procrastination is just fear wearing a mask 🔥",
"Do it now. Later might never come.",
"You're one decision away from a new life.",
"Every task is a vote for who you're becoming.",
"Champions aren't made in comfort zones.",
"Your discipline today is your freedom tomorrow.",
"Stop playing small. You're built for more.",
"The gap between you and your goals? Just work.",
"Nobody's coming to save you. Be your own hero.",
"Momentum is everything. Create it now 🚀",
"The grind is silent. The results are loud.",
"You're either making history or excuses. Choose.",
"Today's the day you'll thank yourself for later 💯",
"Hard work beats talent when talent doesn't work.",
"Your playlist is fire. Your productivity should match ⚡",
"Be obsessed or be average. No in-between.",
"The best time was yesterday. Second best is now.",
"Your dreams are valid. Your excuses aren't.",
"Discomfort is just growth in disguise.",
"You came here to win. Act like it 👊",
"Stack wins. Build momentum. Dominate.",
"The only workout you regret is the one you skip.",
"Your future is created by today's actions.",
"Winners focus on winning. Start focusing.",
"Empty promises or full effort? You decide.",
"Success is lonely until you earn it 🔥",
"Your competition is hungry. Stay hungrier.",
"Do the work nobody sees for the life everyone wants.",
"Doubt yourself later. Dominate now.",
"Make today the reason tomorrow is better.",
"You're capable of insane things. Prove it.",
"Stop waiting. Start winning. Let's go.",
"The scoreboard doesn't care about your feelings 💪",
"Every legend started with day one. This is yours.",
"Do it for the person who believed in you first: you.",
"Your potential expires if you don't use it ⚡",
"Confidence is built through completed tasks.",
"Stop dreaming. Start doing. Make it real 🚀"
];

  const msg = motis[Math.floor(Math.random() * motis.length)];

  client.guilds.cache.forEach(async guild => {
    try {
      const ch =
        guild.systemChannel ||
        guild.channels.cache.find(c => c.isTextBased() && c.permissionsFor(guild.members.me).has('SendMessages'));

      if (!ch) return;

      await ch.send(`🌤️ **Morning boost:** ${msg}`);
    } catch (e) {}
  });
}

async function runMidnightReset() {
  console.log("Running Midnight Reset");

  const midRoasts = [
    "Bro be honest… you cooked today or were you gooning again 💀🔥",
    "Clearing tasks. Don’t tell me you did NOTHING again, background NPC 😭",
    "Wiping today's list. Did you move even once today?",
    "Day’s done. Please say you touched at least ONE task 😂",
    "Resetting… so was today productive or did you just scroll?"
  ];

  for (const uid of Object.keys(data)) {
    const entry = data[uid];
    if (!entry) continue;

    const tasksArr = entry.tasks || [];
    const allDone = tasksArr.length > 0 && tasksArr.every(t => t.checked === true);

    // Update streaks
    if (allDone) {
      entry.streak += 1;
      entry.totalCompleted += tasksArr.length;
      if (entry.streak > entry.bestStreak) entry.bestStreak = entry.streak;
    } else {
      entry.streak = 0;
    }

    const roast = midRoasts[Math.floor(Math.random() * midRoasts.length)];
    const msg = `Hey <@${uid}>,\n${roast}\n🔥 Streak: **${entry.streak}**`;

    // Try sending in their lastToday channel
    try {
      if (entry.lastToday && entry.lastToday.channelId) {
        const ch = await client.channels.fetch(entry.lastToday.channelId);
        await ch.send(msg);
      } else {
        // fallback to system channel
        client.guilds.cache.forEach(async guild => {
          try {
            const ch =
              guild.systemChannel ||
              guild.channels.cache.find(c => c.isTextBased() && c.permissionsFor(guild.members.me).has('SendMessages'));
            if (ch) await ch.send(msg);
          } catch (e) {}
        });
      }
    } catch (e) {}

    // Clear tasks after reset
    entry.tasks = [];
    entry.lastToday = null;
    delete entry._selected;
  }

  saveData(data);
}

  setInterval(async () => {
  const now = new Date();
  const utcHour = now.getUTCHours();
  const utcMin = now.getUTCMinutes();

  if (utcHour === 15 && utcMin === 30) run9pmReminder();     
  if (utcHour === 4 && utcMin === 30) run10amMotivation();   
  if (utcHour === 18 && utcMin === 30) runMidnightReset();   

}, 60 * 1000);


   
});

async function updatePublicMessage(uid) {
  const entry = ensureUser(uid);
  try {
    if (entry.lastToday && entry.lastToday.channelId && entry.lastToday.messageId) {
      const ch = await client.channels.fetch(entry.lastToday.channelId);
      await ch.messages.edit(entry.lastToday.messageId, { content: buildTaskContent(uid) });
    }
  } catch (e) {}
}

client.on('interactionCreate', async interaction => {
  if (interaction.isChatInputCommand()) {
    const uid = interaction.user.id;
    const entry = ensureUser(uid);

     if (interaction.commandName === 'add') {
      const text = interaction.options.getString('text');
      entry.tasks.push({ text, checked: false });
      saveData(data);
      await updatePublicMessage(uid);
      return interaction.reply({ content: `✅ Added: **${text}**`, ephemeral: true });
    }

    if (interaction.commandName === 'edit') {
      const idx = interaction.options.getInteger('index') - 1;
      const text = interaction.options.getString('text');
      if (!entry.tasks[idx]) return interaction.reply({ content: '❌ Invalid task number.', ephemeral: true });
      const oldText = entry.tasks[idx].text;
      entry.tasks[idx].text = text;
      saveData(data);
      await updatePublicMessage(uid);
      return interaction.reply({ content: `✏️ Updated!\nOld: "${oldText}"\nNew: "${text}"`, ephemeral: true });
    }

    if (interaction.commandName === 'delete') {
      const idx = interaction.options.getInteger('index') - 1;
      if (!entry.tasks[idx]) return interaction.reply({ content: '❌ Invalid task number.', ephemeral: true });
      const taskText = entry.tasks[idx].text;
      entry.tasks.splice(idx, 1);
      saveData(data);
      await updatePublicMessage(uid);
      return interaction.reply({ content: `🗑️ Deleted: "${taskText}"`, ephemeral: true });
    }

    if (interaction.commandName === 'check') {
      const idx = interaction.options.getInteger('index') - 1;
      if (!entry.tasks[idx]) return interaction.reply({ content: '❌ Invalid task number.', ephemeral: true });
      entry.tasks[idx].checked = true;
      saveData(data);
      await updatePublicMessage(uid);
      return interaction.reply({ content: `✅ Task #${idx + 1} checked!`, ephemeral: true });
    }

    if (interaction.commandName === 'uncheck') {
      const idx = interaction.options.getInteger('index') - 1;
      if (!entry.tasks[idx]) return interaction.reply({ content: '❌ Invalid task number.', ephemeral: true });
      entry.tasks[idx].checked = false;
      saveData(data);
      await updatePublicMessage(uid);
      return interaction.reply({ content: `❌ Task #${idx + 1} unchecked.`, ephemeral: true });
    }

    if (interaction.commandName === 'today') {
      const content = buildTaskContent(uid);
      let publicMsg;
      
      try {
        const ch = await client.channels.fetch(interaction.channelId);
        
        if (entry.lastToday && 
            entry.lastToday.channelId === interaction.channelId && 
            entry.lastToday.messageId) {
          publicMsg = await ch.messages.fetch(entry.lastToday.messageId).catch(() => null);
          if (publicMsg) {
            await publicMsg.edit({ content });
          } else {
            publicMsg = await ch.send(content);
            entry.lastToday = { 
              guildId: interaction.guildId || null, 
              channelId: ch.id, 
              messageId: publicMsg.id 
            };
          }
        } else {
          publicMsg = await ch.send(content);
          entry.lastToday = { 
            guildId: interaction.guildId || null, 
            channelId: ch.id, 
            messageId: publicMsg.id 
          };
        }
        saveData(data);
      } catch (e) {
        return interaction.reply({ content: 'Failed to post tasks.', ephemeral: true });
      }

      const t = entry.tasks;
      const hasSelection = entry._selected !== undefined && t[entry._selected];
      
      if (!t || t.length === 0) {
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`add_${uid}`)
            .setLabel('➕ Add Your First Task')
            .setStyle(ButtonStyle.Success)
        );
        return interaction.reply({
          content: `**Quick Actions** (private)\nClick below to get started! 🚀`,
          components: [row],
          ephemeral: true
        });
      }

      const taskMenu = new StringSelectMenuBuilder()
        .setCustomId(`select_${uid}`)
        .setPlaceholder('Select a task...')
        .addOptions(t.map((x, i) => ({ 
          label: `${x.checked ? '✅' : '⬜'} ${x.text.slice(0, 80)}`, 
          value: `${i}`,
          description: `Task #${i + 1}`
        })));

      const components = [
        new ActionRowBuilder().addComponents(taskMenu),
        ...buildManagementButtons(uid, hasSelection)
      ];

      await interaction.reply({
        content: `**Quick Actions** (private)\nSelect a task or use buttons below:`,
        components,
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === 'streak') {
      const streak = entry.streak || 0;
      const best = entry.bestStreak || 0;
      let msg = `🔥 **Current Streak:** ${streak} day${streak !== 1 ? 's' : ''}\n`;
      msg += `🏆 **Best Streak:** ${best} day${best !== 1 ? 's' : ''}`;
      if (streak > 0) msg += `\n\n💪 Keep it up! You're on fire!`;
      else msg += `\n\n✨ Start your streak today by completing all tasks!`;
      return interaction.reply({ content: msg, ephemeral: true });
    }

    if (interaction.commandName === 'stats') {
      const streak = entry.streak || 0;
      const best = entry.bestStreak || 0;
      const total = entry.totalCompleted || 0;
      const current = entry.tasks.filter(t => t.checked).length;
      const pending = entry.tasks.length - current;
      
      const msg = `📊 **Your Productivity Stats**\n\n` +
        `🔥 Current Streak: **${streak}** day${streak !== 1 ? 's' : ''}\n` +
        `🏆 Best Streak: **${best}** day${best !== 1 ? 's' : ''}\n` +
        `✅ Total Tasks Completed: **${total}**\n` +
        `📋 Today: **${current}** done, **${pending}** pending\n\n` +
        `${streak >= best && streak > 0 ? '🎉 New record! Keep crushing it!' : '💪 Keep grinding!'}`;
      
      return interaction.reply({ content: msg, ephemeral: true });
    }
  }

  // Button interactions
  if (interaction.isButton()) {
    const parts = interaction.customId.split('_');
    const action = parts[0];
    const owner = parts[1];
    const uid = interaction.user.id;

    if (owner !== uid) return interaction.reply({ content: 'Not your button.', ephemeral: true });
    const entry = ensureUser(uid);

    if (action === 'add') {
      const modal = new ModalBuilder()
        .setCustomId(`addmodal_${uid}`)
        .setTitle('Add New Task');
      const input = new TextInputBuilder()
        .setCustomId('tasktext')
        .setLabel('What do you need to do?')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('e.g., Finish homework, Hit the gym...')
        .setRequired(true);
      modal.addComponents(new ActionRowBuilder().addComponents(input));
      await interaction.showModal(modal);
      return;
    }

    if (action === 'checkall') {
      if (!entry.tasks || entry.tasks.length === 0) {
        return interaction.reply({ content: 'No tasks to check.', ephemeral: true });
      }
      entry.tasks.forEach(t => t.checked = true);
      saveData(data);
      await updatePublicMessage(uid);
      await interaction.update({
        content: '✅ All tasks checked! You\'re crushing it! 💪',
        components: interaction.message.components
      });
      return;
    }

    if (action === 'uncheckall') {
      if (!entry.tasks || entry.tasks.length === 0) {
        return interaction.reply({ content: 'No tasks to uncheck.', ephemeral: true });
      }
      entry.tasks.forEach(t => t.checked = false);
      saveData(data);
      await updatePublicMessage(uid);
      await interaction.update({
        content: '❌ All tasks unchecked. Fresh start!',
        components: interaction.message.components
      });
      return;
    }

    if (['check', 'uncheck', 'edit', 'delete'].includes(action)) {
      if (entry._selected === undefined) {
        return interaction.reply({ content: 'Select a task first using the dropdown.', ephemeral: true });
      }
      const idx = Number(entry._selected);
      if (!entry.tasks[idx]) {
        delete entry._selected;
        saveData(data);
        return interaction.reply({ content: 'Task not found.', ephemeral: true });
      }

      if (action === 'check') {
        entry.tasks[idx].checked = true;
        saveData(data);
        await updatePublicMessage(uid);
        const hasSelection = entry._selected !== undefined && entry.tasks[entry._selected];
        await interaction.update({
          content: `✅ Task checked!\n\n**Quick Actions** (private)\nSelect a task or use buttons below:`,
          components: [
            interaction.message.components[0],
            ...buildManagementButtons(uid, hasSelection)
          ]
        });
      }

      if (action === 'uncheck') {
        entry.tasks[idx].checked = false;
        saveData(data);
        await updatePublicMessage(uid);
        const hasSelection = entry._selected !== undefined && entry.tasks[entry._selected];
        await interaction.update({
          content: `❌ Task unchecked.\n\n**Quick Actions** (private)\nSelect a task or use buttons below:`,
          components: [
            interaction.message.components[0],
            ...buildManagementButtons(uid, hasSelection)
          ]
        });
      }

      if (action === 'edit') {
        const modal = new ModalBuilder()
          .setCustomId(`editmodal_${uid}_${idx}`)
          .setTitle('Edit Task');
        const input = new TextInputBuilder()
          .setCustomId('newtext')
          .setLabel('New task text')
          .setStyle(TextInputStyle.Short)
          .setValue(entry.tasks[idx].text)
          .setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(input));
        await interaction.showModal(modal);
        return;
      }

      if (action === 'delete') {
        const taskText = entry.tasks[idx].text;
        entry.tasks.splice(idx, 1);
        delete entry._selected;
        saveData(data);
        await updatePublicMessage(uid);
        
        if (entry.tasks.length === 0) {
          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`add_${uid}`)
              .setLabel('➕ Add Your First Task')
              .setStyle(ButtonStyle.Success)
          );
          await interaction.update({
            content: `🗑️ Deleted: "${taskText}"\n\n**Quick Actions** (private)\nClick below to add a new task:`,
            components: [row]
          });
        } else {
          const taskMenu = new StringSelectMenuBuilder()
            .setCustomId(`select_${uid}`)
            .setPlaceholder('Select a task...')
            .addOptions(entry.tasks.map((x, i) => ({ 
              label: `${x.checked ? '✅' : '⬜'} ${x.text.slice(0, 80)}`, 
              value: `${i}`,
              description: `Task #${i + 1}`
            })));

          await interaction.update({
            content: `🗑️ Deleted: "${taskText}"\n\n**Quick Actions** (private)\nSelect a task or use buttons below:`,
            components: [
              new ActionRowBuilder().addComponents(taskMenu),
              ...buildManagementButtons(uid, false)
            ]
          });
        }
      }
      return;
    }
  }

  // Select menu
  if (interaction.isStringSelectMenu()) {
    const uid = interaction.user.id;
    const parts = interaction.customId.split('_');
    const type = parts[0];
    const owner = parts[1];
    if (owner !== uid) return interaction.reply({ content: 'Not your menu.', ephemeral: true });
    const entry = ensureUser(uid);

    if (type === 'select') {
      if (!interaction.values || !interaction.values[0]) {
        return interaction.reply({ content: 'Choose a task.', ephemeral: true });
      }
      entry._selected = interaction.values[0];
      saveData(data);
      
      const idx = Number(entry._selected);
      const task = entry.tasks[idx];
      const hasSelection = true;
      
      await interaction.update({
        content: `**Quick Actions** (private)\n📌 Selected: "${task.text}" ${task.checked ? '✅' : '⬜'}\n\nUse buttons below:`,
        components: [
          interaction.message.components[0],
          ...buildManagementButtons(uid, hasSelection)
        ]
      });
      return;
    }
  }

  // Modal submissions
  if (interaction.type === InteractionType.ModalSubmit) {
    const parts = interaction.customId.split('_');
    const modalType = parts[0];
    const uid = interaction.user.id;
    const owner = parts[1];
    
    if (owner !== uid) return interaction.reply({ content: 'Not yours.', ephemeral: true });
    const entry = ensureUser(uid);

    if (modalType === 'addmodal') {
      const taskText = interaction.fields.getTextInputValue('tasktext');
      entry.tasks.push({ text: taskText, checked: false });
      saveData(data);
      await updatePublicMessage(uid);

      const taskMenu = new StringSelectMenuBuilder()
        .setCustomId(`select_${uid}`)
        .setPlaceholder('Select a task...')
        .addOptions(entry.tasks.map((x, i) => ({ 
          label: `${x.checked ? '✅' : '⬜'} ${x.text.slice(0, 80)}`, 
          value: `${i}`,
          description: `Task #${i + 1}`
        })));

      const hasSelection = entry._selected !== undefined && entry.tasks[entry._selected];

      await interaction.update({
        content: `✅ Added: "${taskText}"\n\n**Quick Actions** (private)\nSelect a task or use buttons below:`,
        components: [
          new ActionRowBuilder().addComponents(taskMenu),
          ...buildManagementButtons(uid, hasSelection)
        ]
      });
      return;
    }

    if (modalType === 'editmodal') {
      const idx = Number(parts[2]);
      const newText = interaction.fields.getTextInputValue('newtext');

      if (!entry.tasks[idx]) {
        return interaction.reply({ content: 'Task missing.', ephemeral: true });
      }

      const oldText = entry.tasks[idx].text;
      entry.tasks[idx].text = newText;
      saveData(data);
      await updatePublicMessage(uid);

      const taskMenu = new StringSelectMenuBuilder()
        .setCustomId(`select_${uid}`)
        .setPlaceholder('Select a task...')
        .addOptions(entry.tasks.map((x, i) => ({ 
          label: `${x.checked ? '✅' : '⬜'} ${x.text.slice(0, 80)}`, 
          value: `${i}`,
          description: `Task #${i + 1}`
        })));

      const hasSelection = entry._selected !== undefined && entry.tasks[entry._selected];

      await interaction.update({
        content: `✏️ Updated!\nOld: "${oldText}"\nNew: "${newText}"\n\n**Quick Actions** (private)\nSelect a task or use buttons below:`,
        components: [
          new ActionRowBuilder().addComponents(taskMenu),
          ...buildManagementButtons(uid, hasSelection)
        ]
      });
      return;
    }
  }
});

client.login(TOKEN);