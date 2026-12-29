/* One-off: rename "cartel" wording to "session" wording across all 9 locales. */
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'src', 'locales');

const MAP = {
    en: [
        ['Establish Cartel', 'Create Session'],
        ['Cartel', 'Session'],
        ['cartel', 'session'],
    ],
    fr: [
        ['Fonder un Cartel', 'Créer une Session'],
        ['Les Cartels', 'Les Sessions'],
        ['Tous les Cartels', 'Toutes les Sessions'],
        ['Rechercher des cartels...', 'Rechercher des sessions...'],
        ['Aucun cartel trouvé', 'Aucune session trouvée'],
        ['Nom du Cartel', 'Nom de la Session'],
        ['"CARTELS": "Cartels"', '"CARTELS": "Sessions"'],
        ['Bienvenue dans le cartel.', 'Bienvenue dans la session.'],
        ['Cartel Privé', 'Session Privée'],
        ['De quoi parle ce cartel ?', 'De quoi parle cette session ?'],
        ['Rejoignez le cartel pour voir et publier', 'Rejoignez la session pour voir et publier'],
        ['connexion/déconnexion au cartel', 'connexion/déconnexion à la session'],
        ['la création du cartel', 'la création de la session'],
        ['la mise à jour du cartel', 'la mise à jour de la session'],
        ['la suppression du cartel', 'la suppression de la session'],
        ['cartel', 'session'],
    ],
    de: [
        ['Kartell gründen', 'Sitzung erstellen'],
        ['Die Kartelle', 'Die Sitzungen'],
        ['Alle Kartelle', 'Alle Sitzungen'],
        ['Kartelle suchen...', 'Sitzungen suchen...'],
        ['Keine Kartelle gefunden', 'Keine Sitzungen gefunden'],
        ['Kartellname', 'Sitzungsname'],
        ['"CARTELS": "Kartelle"', '"CARTELS": "Sitzungen"'],
        ['Willkommen im Kartell.', 'Willkommen in der Sitzung.'],
        ['Privates Kartell', 'Private Sitzung'],
        ['Worum geht es in diesem Kartell?', 'Worum geht es in dieser Sitzung?'],
        ['Tritt dem Kartell bei', 'Tritt der Sitzung bei'],
        ['Verlassen des Kartells', 'Verlassen der Sitzung'],
        ['Erstellen des Kartells', 'Erstellen der Sitzung'],
        ['Aktualisieren des Kartells', 'Aktualisieren der Sitzung'],
        ['Löschen des Kartells', 'Löschen der Sitzung'],
        ['Wird gegründet...', 'Wird erstellt...'],
    ],
    es: [
        ['Fundar Cártel', 'Crear Sesión'],
        ['Los Cárteles', 'Las Sesiones'],
        ['Todos los Cárteles', 'Todas las Sesiones'],
        ['Buscar cárteles...', 'Buscar sesiones...'],
        ['No se encontraron cárteles', 'No se encontraron sesiones'],
        ['Nombre del Cártel', 'Nombre de la Sesión'],
        ['"CARTELS": "Cárteles"', '"CARTELS": "Sesiones"'],
        ['Bienvenido al cártel.', 'Bienvenido a la sesión.'],
        ['Cártel Privado', 'Sesión Privada'],
        ['¿De qué trata este cártel?', '¿De qué trata esta sesión?'],
        ['Únete al cártel para ver', 'Únete a la sesión para ver'],
        ['salir del cártel', 'salir de la sesión'],
        ['crear el cártel', 'crear la sesión'],
        ['actualizar el cártel', 'actualizar la sesión'],
        ['eliminar el cártel', 'eliminar la sesión'],
        ['Fundando...', 'Creando...'],
    ],
    ro: [
        ['Înființează Cartel', 'Creează Sesiune'],
        ['Cartelurile', 'Sesiunile'],
        ['Toate Cartelurile', 'Toate Sesiunile'],
        ['Caută carteluri...', 'Caută sesiuni...'],
        ['Nu s-au găsit carteluri', 'Nu s-au găsit sesiuni'],
        ['Numele Cartelului', 'Numele Sesiunii'],
        ['"CARTELS": "Carteluri"', '"CARTELS": "Sesiuni"'],
        ['Bine ai venit în cartel.', 'Bine ai venit în sesiune.'],
        ['Cartel Privat', 'Sesiune Privată'],
        ['Despre ce este acest cartel?', 'Despre ce este această sesiune?'],
        ['Intră în cartel pentru a vedea', 'Intră în sesiune pentru a vedea'],
        ['părăsirea cartelului', 'părăsirea sesiunii'],
        ['crearea cartelului', 'crearea sesiunii'],
        ['actualizarea cartelului', 'actualizarea sesiunii'],
        ['ștergerea cartelului', 'ștergerea sesiunii'],
        ['Se înființează...', 'Se creează...'],
    ],
    ru: [
        ['"CARTELS_TITLE": "Картели"', '"CARTELS_TITLE": "Сессии"'],
        ['Создать Картель', 'Создать Сессию'],
        ['Все Картели', 'Все Сессии'],
        ['Поиск картелей...', 'Поиск сессий...'],
        ['Картели не найдены', 'Сессии не найдены'],
        ['Название Картеля', 'Название Сессии'],
        ['"CARTELS": "Картели"', '"CARTELS": "Сессии"'],
        ['Добро пожаловать в картель.', 'Добро пожаловать на сессию.'],
        ['Приватный Картель', 'Приватная Сессия'],
        ['О чём этот картель?', 'О чём эта сессия?'],
        ['Вступите в картель, чтобы', 'Вступите в сессию, чтобы'],
        ['выходе из картеля', 'выходе из сессии'],
        ['создании картеля', 'создании сессии'],
        ['обновлении картеля', 'обновлении сессии'],
        ['удалении картеля', 'удалении сессии'],
    ],
    tr: [
        ['"CARTELS_TITLE": "Karteller"', '"CARTELS_TITLE": "Oturumlar"'],
        ['Kartel Kur', 'Oturum Kur'],
        ['Tüm Karteller', 'Tüm Oturumlar'],
        ['Kartel ara...', 'Oturum ara...'],
        ['Kartel bulunamadı', 'Oturum bulunamadı'],
        ['Kartel Adı', 'Oturum Adı'],
        ['"CARTELS": "Karteller"', '"CARTELS": "Oturumlar"'],
        ['Kartele hoş geldin.', 'Oturuma hoş geldin.'],
        ['Özel Kartel', 'Özel Oturum'],
        ['Bu kartel ne hakkında?', 'Bu oturum ne hakkında?'],
        ['için kartele katıl', 'için oturuma katıl'],
        ['Kartele katılma/ayrılma hatası', 'Oturuma katılma/ayrılma hatası'],
        ['Kartel oluşturma hatası', 'Oturum oluşturma hatası'],
        ['Kartel güncelleme hatası', 'Oturum güncelleme hatası'],
        ['Kartel silme hatası', 'Oturum silme hatası'],
    ],
    el: [
        ['"CARTELS": "Καρτέλ"', '"CARTELS": "Συνεδρίες"'],
        ['Όλα τα Καρτέλ', 'Όλες οι Συνεδρίες'],
        ['Τα Καρτέλ', 'Οι Συνεδρίες'],
        ['Ίδρυση Καρτέλ', 'Δημιουργία Συνεδρίας'],
        ['Όνομα Καρτέλ', 'Όνομα Συνεδρίας'],
        ['Αναζήτηση καρτέλ...', 'Αναζήτηση συνεδριών...'],
        ['Δεν βρέθηκαν καρτέλ', 'Δεν βρέθηκαν συνεδρίες'],
        ['Μπες στο καρτέλ για να δεις υλικό', 'Μπες στη συνεδρία για να δεις υλικό'],
        ['Καλώς ήρθατε στο καρτέλ.', 'Καλώς ήρθατε στη συνεδρία.'],
        ['Ιδιωτικό Καρτέλ', 'Ιδιωτική Συνεδρία'],
        ['Τι αφορά αυτό το καρτέλ;', 'Τι αφορά αυτή η συνεδρία;'],
        ['Ίδρυση...', 'Δημιουργία...'],
        ['από το καρτέλ', 'από τη συνεδρία'],
        ['δημιουργία καρτέλ', 'δημιουργία συνεδρίας'],
        ['ενημέρωση καρτέλ', 'ενημέρωση συνεδρίας'],
        ['διαγραφή καρτέλ', 'διαγραφή συνεδρίας'],
    ],
    cy: [
        ['"CARTELS": "Καρτέλ"', '"CARTELS": "Συνεδρίες"'],
        ['Όλα τα Καρτέλ', 'Όλες οι Συνεδρίες'],
        ['Τα Καρτέλ', 'Οι Συνεδρίες'],
        ['Ίδρυση Καρτέλ', 'Δημιουργία Συνεδρίας'],
        ['Όνομα Καρτέλ', 'Όνομα Συνεδρίας'],
        ['Αναζήτηση καρτέλ...', 'Αναζήτηση συνεδριών...'],
        ['Δεν βρέθηκαν καρτέλ', 'Δεν βρέθηκαν συνεδρίες'],
        ['Μπες στο καρτέλ για να δεις υλικό', 'Μπες στη συνεδρία για να δεις υλικό'],
        ['Καλώς ήρθατε στο καρτέλ.', 'Καλώς ήρθατε στη συνεδρία.'],
        ['Ιδιωτικό Καρτέλ', 'Ιδιωτική Συνεδρία'],
        ['Τι εν τούτο το καρτέλ;', 'Τι είναι αυτή η συνεδρία;'],
        ['Ίδρυση...', 'Δημιουργία...'],
        ['από το καρτέλ', 'από τη συνεδρία'],
        ['δημιουργία καρτέλ', 'δημιουργία συνεδρίας'],
        ['ενημέρωση καρτέλ', 'ενημέρωση συνεδρίας'],
        ['διαγραφή καρτέλ', 'διαγραφή συνεδρίας'],
    ],
};

let changed = 0;
for (const [lang, pairs] of Object.entries(MAP)) {
    const file = path.join(dir, `${lang}.json`);
    let txt = fs.readFileSync(file, 'utf8');
    for (const [from, to] of pairs) {
        if (txt.includes(from)) {
            txt = txt.split(from).join(to);
            changed++;
        } else {
            console.log(`  [${lang}] NOT FOUND: ${from}`);
        }
    }
    fs.writeFileSync(file, txt, 'utf8');
    console.log(`updated ${lang}.json`);
}
console.log(`done, ${changed} replacements applied`);
