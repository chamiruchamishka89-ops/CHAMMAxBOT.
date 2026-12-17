import makeWASocket, {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import fs from 'fs';
import yts from 'yt-search';
import ytdl from '@distube/ytdl-core';

const BOT_NAME = 'CHAMMAXBOT';
const OWNER_NAME = 'Chamma Official';
const MENU_IMAGE_PATH = './chammax.jpg';

function formatRuntime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return `${h}h ${m}m ${s}s`;
}

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('./auth_info');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        auth: state,
        printQRInTerminal: false
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            console.log('WhatsApp QR Code එක scan කරන්න:');
            qrcode.generate(qr, { small: true });
        }

        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
            console.log('Connection closed. Reconnecting:', shouldReconnect);
            if (shouldReconnect) {
                startBot();
            }
        } else if (connection === 'open') {
            console.log(`✅ ${BOT_NAME} Connected Successfully!`);
        }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;

        const jid = msg.key.remoteJid;
        const pushName = msg.pushName || 'User';
        const body =
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            '';

        const text = body.trim();
        if (!text.startsWith('.')) return;

        const [rawCmd, ...args] = text.slice(1).trim().split(/\s+/);
        const cmd = rawCmd.toLowerCase();
        const query = args.join(' ');

        try {
            // 1. MENU COMMAND (.menu)
            if (cmd === 'menu' || cmd === 'help') {
                const memMB = (process.memoryUsage().rss / 1024 / 1024).toFixed(2);
                const runtime = formatRuntime(process.uptime());

                const menuCaption = [
                    `┌──『 *${BOT_NAME}* 』──┐`,
                    `👋 Hello, *${pushName}*!`,
                    `├──────────────────────`,
                    `│ 「 *COMMANDS PANEL* 」`,
                    `│ ◈ *Runtime:* ${runtime}`,
                    `│ ◈ *Owner:* ©${OWNER_NAME}`,
                    `│ ◈ *Memory:* ${memMB} MB`,
                    `│ ◈ *Status:* 24/7 Active`,
                    `└──────────────────────`,
                    ``,
                    `📌 *Available Commands:*`,
                    `• *.menu* — Show this commands menu`,
                    `• *.song <name / url>* — Download YouTube song`,
                    `• *.film <name / url>* — Download YouTube video/film`,
                    ``,
                    `⚡ Powered By *${BOT_NAME}*`
                ].join('\n');

                if (fs.existsSync(MENU_IMAGE_PATH)) {
                    await sock.sendMessage(
                        jid,
                        {
                            image: fs.readFileSync(MENU_IMAGE_PATH),
                            caption: menuCaption
                        },
                        { quoted: msg }
                    );
                } else {
                    await sock.sendMessage(jid, { text: menuCaption }, { quoted: msg });
                }
            }

            // 2. SONG COMMAND (.song)
            else if (cmd === 'song') {
                if (!query) {
                    return await sock.sendMessage(
                        jid,
                        {
                            text: '❌ සින්දුවේ නම හෝ YouTube link එක දෙන්න.\nඋදාහරණය: *.song Shape of You*'
                        },
                        { quoted: msg }
                    );
                }

                await sock.sendMessage(jid, { text: '🔍 සින්දුව සොයමින් පවතී...' }, { quoted: msg });

                const videoUrl = ytdl.validateURL(query)
                    ? query
                    : (await yts(query)).videos?.[0]?.url;

                if (!videoUrl) {
                    return await sock.sendMessage(jid, { text: '❌ සින්දුව හමු නොවීය.' }, { quoted: msg });
                }

                const info = await ytdl.getInfo(videoUrl);
                const title = info.videoDetails.title;
                const tempAudio = `./temp_${Date.now()}.mp3`;

                await sock.sendMessage(jid, { text: `⬇️ Downloading: *${title}*` }, { quoted: msg });

                await new Promise((resolve, reject) => {
                    const stream = ytdl(videoUrl, {
                        filter: 'audioonly',
                        quality: 'highestaudio'
                    }).pipe(fs.createWriteStream(tempAudio));

                    stream.on('finish', resolve);
                    stream.on('error', reject);
                });

                await sock.sendMessage(
                    jid,
                    {
                        audio: fs.readFileSync(tempAudio),
                        mimetype: 'audio/mpeg',
                        ptt: false
                    },
                    { quoted: msg }
                );

                fs.unlinkSync(tempAudio);
            }

            // 3. FILM / VIDEO COMMAND (.film)
            else if (cmd === 'film' || cmd === 'video') {
                if (!query) {
                    return await sock.sendMessage(
                        jid,
                        {
                            text: '❌ Film/Video එකේ නම හෝ YouTube link එක දෙන්න.\nඋදාහරණය: *.film Action Movie trailer*'
                        },
                        { quoted: msg }
                    );
                }

                await sock.sendMessage(jid, { text: '🔍 Video එක සොයමින් පවතී...' }, { quoted: msg });

                const videoUrl = ytdl.validateURL(query)
                    ? query
                    : (await yts(query)).videos?.[0]?.url;

                if (!videoUrl) {
                    return await sock.sendMessage(jid, { text: '❌ Video එක හමු නොවීය.' }, { quoted: msg });
                }

                const info = await ytdl.getInfo(videoUrl);
                const title = info.videoDetails.title;
                const tempVideo = `./temp_${Date.now()}.mp4`;

                await sock.sendMessage(jid, { text: `⬇️ Downloading: *${title}*` }, { quoted: msg });

                await new Promise((resolve, reject) => {
                    const stream = ytdl(videoUrl, {
                        quality: '18'
                    }).pipe(fs.createWriteStream(tempVideo));

                    stream.on('finish', resolve);
                    stream.on('error', reject);
                });

                await sock.sendMessage(
                    jid,
                    {
                        video: fs.readFileSync(tempVideo),
                        mimetype: 'video/mp4',
                        caption: `🎬 *${title}*`
                    },
                    { quoted: msg }
                );

                fs.unlinkSync(tempVideo);
            }
        } catch (err) {
            console.error('Bot Error:', err);
            await sock.sendMessage(
                jid,
                {
                    text: '⚠️ Download කිරීමේදී ගැටලුවක් ඇති විය. වෙනත් නමක් හෝ link එකක් උත්සාහ කරන්න.'
                },
                { quoted: msg }
            );
        }
    });
}

startBot();
