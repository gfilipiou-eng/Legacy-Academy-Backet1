import webpush from 'web-push';
import User from '../models/User.js';

const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || 'BLmd-rNScVaLovPO04dQWFT54B0jgpHhyu1wk-lroXv7-C23M16JvH6vu0s0CL5DoOEST_GGyQtlC4LllmCbdCc';
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || 'FIKQWKEnzk4PTREd3kuw1uNc2urq4kxNiFhbZ0hpULA';
const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:admin@legacyacademy.com';

webpush.setVapidDetails(
    vapidSubject,
    vapidPublicKey,
    vapidPrivateKey
);

const DEFAULT_ICON = '/Applogo.png?v=20261213b';
const DEFAULT_BADGE = '/favicon.png?v=20261213b';

export const truncatePreview = (text, maxLen = 115) => {
    if (!text || typeof text !== 'string') return '';
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    return clean.length > maxLen ? `${clean.slice(0, maxLen - 1).trimEnd()}…` : clean;
};

const xorCipher = (text, key) => {
    let result = '';
    for (let i = 0; i < text.length; i++) {
        result += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    }
    return result;
};

export const tryDecodeMessagePreview = (text, user1, user2) => {
    if (!text || typeof text !== 'string') return '';
    if (!text.startsWith('E2EE::')) return truncatePreview(text);
    try {
        const key = [String(user1 || ''), String(user2 || '')].sort().join('-');
        const raw = text.replace('E2EE::', '');
        const decoded = xorCipher(decodeURIComponent(Buffer.from(raw, 'base64').toString('utf8')), key);
        return truncatePreview(decoded);
    } catch {
        return '';
    }
};

const PUSH_STRINGS = {
    en: {
        commented: (text) => (text ? `Commented: "${text}"` : 'Commented on your post'),
        commentedVoice: 'Sent a voice comment on your post',
        replied: (text) => (text ? `Replied: "${text}"` : 'Replied to your comment'),
        repliedVoice: 'Sent a voice reply to your comment',
        likedPost: (text) => (text ? `Liked your post: "${text}"` : 'Liked your post'),
        likedPhoto: 'Liked your photo',
        likedVideo: 'Liked your video',
        dislikedPost: (text) => (text ? `Disliked your post: "${text}"` : 'Disliked your post'),
        reactedPost: (emoji, text) => (text ? `Reacted ${emoji} to: "${text}"` : `Reacted ${emoji} to your post`),
        reposted: (text) => (text ? `Reposted: "${text}"` : 'Reposted your post'),
        commentLiked: (text) => (text ? `Liked your comment: "${text}"` : 'Liked your comment'),
        commentReacted: (emoji, text) => (text ? `Reacted ${emoji} to your comment: "${text}"` : `Reacted ${emoji} to your comment`),
        commentPinned: (text) => (text ? `Pinned your comment: "${text}"` : 'Pinned your comment'),
        mentionedPost: (text) => (text ? `Mentioned you: "${text}"` : 'Mentioned you in a post'),
        mentionedComment: (text) => (text ? `Mentioned you in a comment: "${text}"` : 'Mentioned you in a comment'),
        sentPhoto: 'Sent a photo',
        sentVoice: 'Sent a voice message',
        sentMessage: 'Sent you a message',
        followed: 'Started following you',
        followRequest: 'Requested to follow you',
        followAccepted: 'Accepted your follow request',
        commentTitle: (u) => `${u} · Comment`,
        replyTitle: (u) => `${u} · Reply`,
        postTitle: (u) => `${u}`,
        photoWord: 'photo',
        videoWord: 'video',
    },
    el: {
        commented: (text) => (text ? `Σχολίασε: "${text}"` : 'Σχολίασε τη δημοσίευσή σου'),
        commentedVoice: 'Έστειλε φωνητικό σχόλιο στη δημοσίευσή σου',
        replied: (text) => (text ? `Απάντησε: "${text}"` : 'Απάντησε στο σχόλιό σου'),
        repliedVoice: 'Έστειλε φωνητική απάντηση στο σχόλιό σου',
        likedPost: (text) => (text ? `Του άρεσε: "${text}"` : 'Του άρεσε η δημοσίευσή σου'),
        likedPhoto: 'Του άρεσε η φωτογραφία σου',
        likedVideo: 'Του άρεσε το βίντεό σου',
        dislikedPost: (text) => (text ? `Δεν του άρεσε: "${text}"` : 'Δεν του άρεσε η δημοσίευσή σου'),
        reactedPost: (emoji, text) => (text ? `Αντέδρασε ${emoji} σε: "${text}"` : `Αντέδρασε ${emoji} στη δημοσίευσή σου`),
        reposted: (text) => (text ? `Αναδημοσίευσε: "${text}"` : 'Αναδημοσίευσε τη δημοσίευσή σου'),
        commentLiked: (text) => (text ? `Του άρεσε το σχόλιό σου: "${text}"` : 'Του άρεσε το σχόλιό σου'),
        commentReacted: (emoji, text) => (text ? `Αντέδρασε ${emoji} στο σχόλιό σου: "${text}"` : `Αντέδρασε ${emoji} στο σχόλιό σου`),
        commentPinned: (text) => (text ? `Καρφίτσωσε το σχόλιό σου: "${text}"` : 'Καρφίτσωσε το σχόλιό σου'),
        mentionedPost: (text) => (text ? `Σε ανέφερε: "${text}"` : 'Σε ανέφερε σε δημοσίευση'),
        mentionedComment: (text) => (text ? `Σε ανέφερε σε σχόλιο: "${text}"` : 'Σε ανέφερε σε σχόλιο'),
        sentPhoto: 'Έστειλε φωτογραφία',
        sentVoice: 'Έστειλε φωνητικό μήνυμα',
        sentMessage: 'Σου έστειλε μήνυμα',
        followed: 'Άρχισε να σε ακολουθεί',
        followRequest: 'Ζήτησε να σε ακολουθήσει',
        followAccepted: 'Αποδέχτηκε το αίτημα παρακολούθησης',
        commentTitle: (u) => `${u} · Σχόλιο`,
        replyTitle: (u) => `${u} · Απάντηση`,
        postTitle: (u) => `${u}`,
    },
    de: {
        commented: (text) => (text ? `Kommentiert: "${text}"` : 'Hat deinen Beitrag kommentiert'),
        commentedVoice: 'Hat eine Sprachnachricht kommentiert',
        replied: (text) => (text ? `Antwort: "${text}"` : 'Hat auf deinen Kommentar geantwortet'),
        repliedVoice: 'Hat mit einer Sprachnachricht geantwortet',
        likedPost: (text) => (text ? `Gefällt: "${text}"` : 'Hat deinen Beitrag geliked'),
        likedPhoto: 'Hat dein Foto geliked',
        likedVideo: 'Hat dein Video geliked',
        dislikedPost: (text) => (text ? `Gefällt nicht: "${text}"` : 'Hat deinen Beitrag gedisliked'),
        reactedPost: (emoji, text) => (text ? `Reagierte ${emoji} auf: "${text}"` : `Reagierte ${emoji} auf deinen Beitrag`),
        reposted: (text) => (text ? `Repostet: "${text}"` : 'Hat deinen Beitrag repostet'),
        commentLiked: (text) => (text ? `Gefällt Kommentar: "${text}"` : 'Hat deinen Kommentar geliked'),
        commentReacted: (emoji, text) => (text ? `Reagierte ${emoji} auf Kommentar: "${text}"` : `Reagierte ${emoji} auf deinen Kommentar`),
        commentPinned: (text) => (text ? `Kommentar angeheftet: "${text}"` : 'Hat deinen Kommentar angeheftet'),
        mentionedPost: (text) => (text ? `Hat dich erwähnt: "${text}"` : 'Hat dich in einem Beitrag erwähnt'),
        mentionedComment: (text) => (text ? `Erwähnung im Kommentar: "${text}"` : 'Hat dich in einem Kommentar erwähnt'),
        sentPhoto: 'Hat ein Foto gesendet',
        sentVoice: 'Hat eine Sprachnachricht gesendet',
        sentMessage: 'Hat dir eine Nachricht gesendet',
        followed: 'Folgt dir jetzt',
        followRequest: 'Möchte dir folgen',
        followAccepted: 'Hat deine Anfrage angenommen',
        commentTitle: (u) => `${u} · Kommentar`,
        replyTitle: (u) => `${u} · Antwort`,
        postTitle: (u) => `${u}`,
    },
    es: {
        commented: (text) => (text ? `Comentó: "${text}"` : 'Comentó tu publicación'),
        commentedVoice: 'Envió un comentario de voz',
        replied: (text) => (text ? `Respondió: "${text}"` : 'Respondió a tu comentario'),
        repliedVoice: 'Envió una respuesta de voz',
        likedPost: (text) => (text ? `Le gustó: "${text}"` : 'Le gustó tu publicación'),
        likedPhoto: 'Le gustó tu foto',
        likedVideo: 'Le gustó tu video',
        dislikedPost: (text) => (text ? `No le gustó: "${text}"` : 'No le gustó tu publicación'),
        reactedPost: (emoji, text) => (text ? `Reaccionó ${emoji} a: "${text}"` : `Reaccionó ${emoji} a tu publicación`),
        reposted: (text) => (text ? `Republicó: "${text}"` : 'Republicó tu publicación'),
        commentLiked: (text) => (text ? `Le gustó tu comentario: "${text}"` : 'Le gustó tu comentario'),
        commentReacted: (emoji, text) => (text ? `Reaccionó ${emoji} a tu comentario: "${text}"` : `Reaccionó ${emoji} a tu comentario`),
        commentPinned: (text) => (text ? `Fijó tu comentario: "${text}"` : 'Fijó tu comentario'),
        mentionedPost: (text) => (text ? `Te mencionó: "${text}"` : 'Te mencionó en una publicación'),
        mentionedComment: (text) => (text ? `Te mencionó en un comentario: "${text}"` : 'Te mencionó en un comentario'),
        sentPhoto: 'Envió una foto',
        sentVoice: 'Envió un mensaje de voz',
        sentMessage: 'Te envió un mensaje',
        followed: 'Comenzó a seguirte',
        followRequest: 'Solicitó seguirte',
        followAccepted: 'Aceptó tu solicitud',
        commentTitle: (u) => `${u} · Comentario`,
        replyTitle: (u) => `${u} · Respuesta`,
        postTitle: (u) => `${u}`,
    },
    fr: {
        commented: (text) => (text ? `A commenté : "${text}"` : 'A commenté votre publication'),
        commentedVoice: 'A envoyé un commentaire vocal',
        replied: (text) => (text ? `A répondu : "${text}"` : 'A répondu à votre commentaire'),
        repliedVoice: 'A envoyé une réponse vocale',
        likedPost: (text) => (text ? `A aimé : "${text}"` : 'A aimé votre publication'),
        likedPhoto: 'A aimé votre photo',
        likedVideo: 'A aimé votre vidéo',
        dislikedPost: (text) => (text ? `N’a pas aimé : "${text}"` : 'N’a pas aimé votre publication'),
        reactedPost: (emoji, text) => (text ? `A réagi ${emoji} à : "${text}"` : `A réagi ${emoji} à votre publication`),
        reposted: (text) => (text ? `A republié : "${text}"` : 'A republié votre publication'),
        commentLiked: (text) => (text ? `A aimé votre commentaire : "${text}"` : 'A aimé votre commentaire'),
        commentReacted: (emoji, text) => (text ? `A réagi ${emoji} à votre commentaire : "${text}"` : `A réagi ${emoji} à votre commentaire`),
        commentPinned: (text) => (text ? `A épinglé votre commentaire : "${text}"` : 'A épinglé votre commentaire'),
        mentionedPost: (text) => (text ? `Vous a mentionné : "${text}"` : 'Vous a mentionné dans un post'),
        mentionedComment: (text) => (text ? `Mention en commentaire : "${text}"` : 'Vous a mentionné en commentaire'),
        sentPhoto: 'A envoyé une photo',
        sentVoice: 'A envoyé un message vocal',
        sentMessage: 'Vous a envoyé un message',
        followed: 'A commencé à vous suivre',
        followRequest: 'Souhaite vous suivre',
        followAccepted: 'A accepté votre demande',
        commentTitle: (u) => `${u} · Commentaire`,
        replyTitle: (u) => `${u} · Réponse`,
        postTitle: (u) => `${u}`,
    },
    ro: {
        commented: (text) => (text ? `A comentat: "${text}"` : 'A comentat la postarea ta'),
        commentedVoice: 'A trimis un comentariu vocal',
        replied: (text) => (text ? `A răspuns: "${text}"` : 'A răspuns la comentariul tău'),
        repliedVoice: 'A trimis un răspuns vocal',
        likedPost: (text) => (text ? `A apreciat: "${text}"` : 'A apreciat postarea ta'),
        likedPhoto: 'A apreciat fotografia ta',
        likedVideo: 'A apreciat videoclipul tău',
        dislikedPost: (text) => (text ? `Nu a apreciat: "${text}"` : 'Nu a apreciat postarea ta'),
        reactedPost: (emoji, text) => (text ? `A reacționat ${emoji} la: "${text}"` : `A reacționat ${emoji} la postarea ta`),
        reposted: (text) => (text ? `A repostat: "${text}"` : 'A repostat postarea ta'),
        commentLiked: (text) => (text ? `A apreciat comentariul: "${text}"` : 'A apreciat comentariul tău'),
        commentReacted: (emoji, text) => (text ? `A reacționat ${emoji} la comentariu: "${text}"` : `A reacționat ${emoji} la comentariul tău`),
        commentPinned: (text) => (text ? `A fixat comentariul tău: "${text}"` : 'A fixat comentariul tău'),
        mentionedPost: (text) => (text ? `Te-a menționat: "${text}"` : 'Te-a menționat într-o postare'),
        mentionedComment: (text) => (text ? `Te-a menționat: "${text}"` : 'Te-a menționat într-un comentariu'),
        sentPhoto: 'A trimis o fotografie',
        sentVoice: 'A trimis un mesaj vocal',
        sentMessage: 'Ți-a trimis un mesaj',
        followed: 'A început să te urmărească',
        followRequest: 'A cerut să te urmărească',
        followAccepted: 'A acceptat cererea ta',
        commentTitle: (u) => `${u} · Comentariu`,
        replyTitle: (u) => `${u} · Răspuns`,
        postTitle: (u) => `${u}`,
    },
    ru: {
        commented: (text) => (text ? `Комментарий: "${text}"` : 'Прокомментировал ваш пост'),
        commentedVoice: 'Отправил голосовой комментарий',
        replied: (text) => (text ? `Ответ: "${text}"` : 'Ответил на ваш комментарий'),
        repliedVoice: 'Отправил голосовой ответ',
        likedPost: (text) => (text ? `Оценил: "${text}"` : 'Оценил ваш пост'),
        likedPhoto: 'Оценил ваше фото',
        likedVideo: 'Оценил ваше видео',
        dislikedPost: (text) => (text ? `Дизлайк: "${text}"` : 'Поставил дизлайк вашему посту'),
        reactedPost: (emoji, text) => (text ? `Реакция ${emoji} на: "${text}"` : `Отреагировал ${emoji} на ваш пост`),
        reposted: (text) => (text ? `Репост: "${text}"` : 'Сделал репост вашей записи'),
        commentLiked: (text) => (text ? `Оценил комментарий: "${text}"` : 'Оценил ваш комментарий'),
        commentReacted: (emoji, text) => (text ? `Реакция ${emoji} на комментарий: "${text}"` : `Отреагировал ${emoji} на комментарий`),
        commentPinned: (text) => (text ? `Закрепил комментарий: "${text}"` : 'Закрепил ваш комментарий'),
        mentionedPost: (text) => (text ? `Упомянул вас: "${text}"` : 'Упомянул вас в посте'),
        mentionedComment: (text) => (text ? `Упомянул вас: "${text}"` : 'Упомянул вас в комментарии'),
        sentPhoto: 'Отправил фото',
        sentVoice: 'Отправил голосовое сообщение',
        sentMessage: 'Отправил вам сообщение',
        followed: 'Подписался на вас',
        followRequest: 'Хочет подписаться на вас',
        followAccepted: 'Принял ваш запрос',
        commentTitle: (u) => `${u} · Комментарий`,
        replyTitle: (u) => `${u} · Ответ`,
        postTitle: (u) => `${u}`,
    },
    tr: {
        commented: (text) => (text ? `Yorum yaptı: "${text}"` : 'Gönderine yorum yaptı'),
        commentedVoice: 'Sesli yorum gönderdi',
        replied: (text) => (text ? `Yanıtladı: "${text}"` : 'Yorumuna yanıt verdi'),
        repliedVoice: 'Sesli yanıt gönderdi',
        likedPost: (text) => (text ? `Beğendi: "${text}"` : 'Gönderini beğendi'),
        likedPhoto: 'Fotoğrafını beğendi',
        likedVideo: 'Videonu beğendi',
        dislikedPost: (text) => (text ? `Beğenmedi: "${text}"` : 'Gönderini beğenmedi'),
        reactedPost: (emoji, text) => (text ? `${emoji} tepkisi verdi: "${text}"` : `Gönderine ${emoji} tepkisi verdi`),
        reposted: (text) => (text ? `Yeniden paylaştı: "${text}"` : 'Gönderini yeniden paylaştı'),
        commentLiked: (text) => (text ? `Yorumunu beğendi: "${text}"` : 'Yorumunu beğendi'),
        commentReacted: (emoji, text) => (text ? `Yorumuna ${emoji} verdi: "${text}"` : `Yorumuna ${emoji} tepkisi verdi`),
        commentPinned: (text) => (text ? `Yorumunu sabitledi: "${text}"` : 'Yorumunu sabitledi'),
        mentionedPost: (text) => (text ? `Senden bahsetti: "${text}"` : 'Bir gönderide senden bahsetti'),
        mentionedComment: (text) => (text ? `Yorumda bahsetti: "${text}"` : 'Bir yorumda senden bahsetti'),
        sentPhoto: 'Bir fotoğraf gönderdi',
        sentVoice: 'Bir sesli mesaj gönderdi',
        sentMessage: 'Sana mesaj gönderdi',
        followed: 'Seni takip etmeye başladı',
        followRequest: 'Seni takip etmek istiyor',
        followAccepted: 'Takip isteğini kabul etti',
        commentTitle: (u) => `${u} · Yorum`,
        replyTitle: (u) => `${u} · Yanıt`,
        postTitle: (u) => `${u}`,
    },
};
PUSH_STRINGS.cy = PUSH_STRINGS.el;

export const getPushStrings = (lang = 'en') => {
    const code = String(lang || 'en').slice(0, 2).toLowerCase();
    return PUSH_STRINGS[code] || PUSH_STRINGS.en;
};

/**
 * Send a rich, localized Web Push notification to all of a user's registered devices.
 * Accepts either a plain payload `{ title, body, url, ... }` OR a `buildPayload(strings, user)` callback.
 */
export const sendWebPushNotification = async (userId, payloadOrBuilder) => {
    try {
        const user = await User.findById(userId).select('pushSubscriptions settings.language').lean();
        if (!user || !Array.isArray(user.pushSubscriptions) || user.pushSubscriptions.length === 0) {
            return;
        }

        const lang = user?.settings?.language || 'en';
        const strings = getPushStrings(lang);
        const rawPayload = typeof payloadOrBuilder === 'function'
            ? payloadOrBuilder(strings, user)
            : payloadOrBuilder;

        if (!rawPayload || (!rawPayload.title && !rawPayload.body)) return;

        const safeIcon = (rawPayload.icon && /^https?:\/\//i.test(rawPayload.icon))
            ? rawPayload.icon
            : DEFAULT_ICON;
        const safeImage = (rawPayload.image && /^https?:\/\//i.test(rawPayload.image))
            ? rawPayload.image
            : undefined;

        const normalizedPayload = {
            title: String(rawPayload.title || 'Legacy'),
            body: String(rawPayload.body || ''),
            url: String(rawPayload.url || '/'),
            icon: safeIcon,
            badge: rawPayload.badge || DEFAULT_BADGE,
            ...(safeImage ? { image: safeImage } : {}),
            tag: rawPayload.tag ? String(rawPayload.tag) : undefined,
            renotify: Boolean(rawPayload.renotify ?? true),
            timestamp: rawPayload.timestamp || Date.now(),
            data: {
                url: String(rawPayload.url || '/'),
                type: rawPayload.type || 'system',
                recipientUserId: String(userId),
                postId: rawPayload.postId ? String(rawPayload.postId) : undefined,
                senderId: rawPayload.senderId ? String(rawPayload.senderId) : undefined,
                senderUsername: rawPayload.senderUsername || undefined,
                ...(rawPayload.data || {}),
            },
        };

        const payloadString = JSON.stringify(normalizedPayload);

        const promises = user.pushSubscriptions.map(async (subscription) => {
            try {
                await webpush.sendNotification(subscription, payloadString);
            } catch (error) {
                if (error.statusCode === 410 || error.statusCode === 404) {
                    await User.findByIdAndUpdate(userId, {
                        $pull: { pushSubscriptions: { endpoint: subscription.endpoint } }
                    });
                } else {
                    console.error('Web Push Error:', error?.statusCode || error?.message || error);
                }
            }
        });

        await Promise.all(promises);
    } catch (err) {
        console.error('Failed to send push notification:', err);
    }
};

export { vapidPublicKey };
