const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder,
  MessageFlags,
  Events,
} = require('discord.js');
const { createCanvas, loadImage } = require('canvas');
const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => {
  res.status(200).send('OK');
});

app.listen(PORT, () => {
  console.log(`Health server running on port ${PORT}`);
});

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

// ================= الإعدادات =================
const TOKEN = process.env.DISCORD_TOKEN;
const RATE_PANEL_CHANNEL_ID = '1585977622062694442'; // روم تقييم-٢
const FEEDBACK_CHANNEL_ID = '1577933262217805896';   // روم التقييم العام
const BANNER_PATH = path.join(__dirname, 'IMG_0624.jpeg');
// =============================================

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = text.split(' ');
  let line = '';
  const lines = [];

  for (let i = 0; i < words.length; i++) {
    const testLine = line + words[i] + ' ';
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && i > 0) {
      lines.push(line.trim());
      line = words[i] + ' ';
      if (lines.length === maxLines - 1) break;
    } else {
      line = testLine;
    }
  }
  lines.push(line.trim());

  lines.forEach((l, index) => {
    ctx.fillText(l, x, y + index * lineHeight);
  });
}

async function createReviewImage({ username, avatarURL, rating, comment }) {
  const width = 1280;
  const height = 720;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 1) البنر الأساسي
  const banner = await loadImage(BANNER_PATH);
  ctx.drawImage(banner, 0, 0, width, height);

  // 2) البطاقة الضبابية في المنتصف
  const cardX = 110;
  const cardY = 175;
  const cardW = 1060;
  const cardH = 370;
  const cardR = 45;

  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.clip();
  ctx.filter = 'blur(12px)';
  ctx.drawImage(banner, 0, 0, width, height);
  ctx.filter = 'none';

  ctx.fillStyle = 'rgba(0, 65, 58, 0.35)';
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.restore();

  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // 3) الافتار الدائري بدون إطار
  const avatar = await loadImage(avatarURL);
  const avatarX = 285;
  const avatarY = 360;
  const avatarRadius = 115;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarRadius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(
    avatar,
    avatarX - avatarRadius,
    avatarY - avatarRadius,
    avatarRadius * 2,
    avatarRadius * 2
  );
  ctx.restore();

  // 4) اسم العميل
  const textRightX = 1080;
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';

  ctx.save();
  roundRect(ctx, 430, 225, 360, 65, 32);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`العميل: ${username}`, 755, 270);

  // 5) النجوم
  const starSize = 38;
  const startStarsX = 435;
  const starsY = 342;
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';

  ctx.font = `bold ${starSize}px sans-serif`;
  for (let i = 1; i <= 5; i++) {
    ctx.fillStyle = i <= rating ? '#FFD24C' : 'rgba(255, 255, 255, 0.25)';
    ctx.fillText('★', startStarsX + (i - 1) * 44, starsY);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`(${rating}/5)`, startStarsX + 230, starsY - 3);

  // 6) التعليق
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';

  ctx.fillStyle = '#E6FFF9';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('التعليق:', textRightX, 395);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '28px sans-serif';
  wrapText(ctx, comment, textRightX, 442, 640, 42, 3);

  return canvas.toBuffer('image/png');
}

client.once(Events.ClientReady, async () => {
  console.log(`Logged in as ${client.user.tag}`);

  try {
    const panelChannel = await client.channels.fetch(RATE_PANEL_CHANNEL_ID);
    if (!panelChannel) return;

    const messages = await panelChannel.messages.fetch({ limit: 10 });
    const alreadySent = messages.some(
      (m) => m.author.id === client.user.id && m.components.length > 0
    );

    if (!alreadySent) {
      const selectMenu = new StringSelectMenuBuilder()
        .setCustomId('select_rate_stars')
        .setPlaceholder('اختر عدد النجوم لتقييم الخدمة...')
        .addOptions(
          new StringSelectMenuOptionBuilder().setLabel('5 نجوم - ممتاز جداً').setValue('5').setEmoji('⭐'),
          new StringSelectMenuOptionBuilder().setLabel('4 نجوم - جيد جداً').setValue('4').setEmoji('⭐'),
          new StringSelectMenuOptionBuilder().setLabel('3 نجوم - جيد').setValue('3').setEmoji('⭐'),
          new StringSelectMenuOptionBuilder().setLabel('نجمتين - مقبول').setValue('2').setEmoji('⭐'),
          new StringSelectMenuOptionBuilder().setLabel('نجمة واحدة - سيئ').setValue('1').setEmoji('⭐')
        );

      const row = new ActionRowBuilder().addComponents(selectMenu);

      await panelChannel.send({
        content: 'شكراً لتعاملك معنا! اختر تقييمك من القائمة بالأسفل، ثم اكتب تعليقك:',
        components: [row],
      });
    }
  } catch (err) {
    console.error('خطأ في إرسال قائمة التقييم:', err);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isStringSelectMenu() && interaction.customId === 'select_rate_stars') {
    const selectedStars = interaction.values[0];

    const modal = new ModalBuilder()
      .setCustomId(`submit_rate_modal_${selectedStars}`)
      .setTitle(`تقييم الخدمة (${selectedStars}/5 نجوم)`);

    const commentInput = new TextInputBuilder()
      .setCustomId('comment')
      .setLabel('تعليقك (إجباري)')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('اكتب رأيك في الخدمة والتعامل...')
      .setMinLength(2)
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(commentInput));

    await interaction.showModal(modal);
    return;
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith('submit_rate_modal_')) {
    const rating = parseInt(interaction.customId.replace('submit_rate_modal_', ''), 10) || 5;
    const comment = interaction.fields.getTextInputValue('comment').trim();

    if (!comment) {
      await interaction.reply({
        content: 'لازم تكتب تعليقك قبل الإرسال.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const imageBuffer = await createReviewImage({
        username: interaction.user.username,
        avatarURL: interaction.user.displayAvatarURL({ extension: 'png', size: 256 }),
        rating,
        comment,
      });

      const feedbackChannel = await client.channels.fetch(FEEDBACK_CHANNEL_ID);
      const attachment = new AttachmentBuilder(imageBuffer, { name: 'feedback.png' });

      await feedbackChannel.send({
        content: `شكراً لك لاختيارنا ✨ <@${interaction.user.id}>`,
        files: [attachment],
      });

      await interaction.editReply({
        content: 'تم إرسال تقييمك بنجاح في روم التقييمات، يعطيك العافية.',
      });
    } catch (err) {
      console.error('خطأ في إرسال التقييم:', err);
      await interaction.editReply({
        content: 'حدث خطأ أثناء إنشاء صورة التقييم، حاول مرة أخرى.',
      });
    }
  }
});

client.login(TOKEN);
