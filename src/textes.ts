// Textes de l'e-mail de confirmation et de la page billet, en 3 langues.
export type Lang = 'fr' | 'en' | 'es';

export const ADRESSE = 'Quai Gustave-Ador 24, 1207 Genève';

export const T: Record<Lang, {
  sujet: string;
  bonjour: (p: string) => string;
  note: string;
  quand: (c: string) => string;
  montrer: string;
  code: string;
  payer: string;
  unParPersonne: string;
  lienBillet: string;
  pied: (site: string) => string;
  billetTitre: string;
  billetServi: string;
  introuvable: string;
}> = {
  fr: {
    sujet: 'Votre burger à 2 francs est réservé',
    bonjour: (p) => `Bonjour ${p},`,
    note: 'c’est noté : votre burger à 2 francs vous attend pour l’ouverture d’Atelier Paris Burger à Genève.',
    quand: (c) => `Samedi 19 décembre${c ? `, ${c}` : ''}`,
    montrer: 'Présentez ce QR code au comptoir.',
    code: 'Votre code',
    payer: '2 CHF à payer sur place.',
    unParPersonne: 'Un burger par personne, sur présentation du QR code.',
    lienBillet: 'Afficher mon QR code',
    pied: (s) => `Vous recevez cet e-mail parce que vous avez réservé sur ${s}.`,
    billetTitre: 'Votre burger à 2 francs',
    billetServi: 'Ce burger a déjà été servi.',
    introuvable: 'Réservation introuvable.',
  },
  en: {
    sujet: 'Your 2-franc burger is booked',
    bonjour: (p) => `Hello ${p},`,
    note: 'it’s booked: your 2-franc burger is waiting for you at the opening of Atelier Paris Burger in Geneva.',
    quand: (c) => `Saturday 19 December${c ? `, ${c}` : ''}`,
    montrer: 'Show this QR code at the counter.',
    code: 'Your code',
    payer: 'CHF 2 to pay on site.',
    unParPersonne: 'One burger per person, on presentation of the QR code.',
    lienBillet: 'Show my QR code',
    pied: (s) => `You are receiving this e-mail because you booked on ${s}.`,
    billetTitre: 'Your 2-franc burger',
    billetServi: 'This burger has already been served.',
    introuvable: 'Booking not found.',
  },
  es: {
    sujet: 'Tu burger a 2 francos está reservado',
    bonjour: (p) => `Hola ${p}:`,
    note: 'ya está: tu burger a 2 francos te espera en la apertura de Atelier Paris Burger en Ginebra.',
    quand: (c) => `Sábado 19 de diciembre${c ? `, ${c}` : ''}`,
    montrer: 'Enseña este código QR en el mostrador.',
    code: 'Tu código',
    payer: '2 CHF a pagar en el local.',
    unParPersonne: 'Un burger por persona, presentando el código QR.',
    lienBillet: 'Ver mi código QR',
    pied: (s) => `Recibes este e-mail porque reservaste en ${s}.`,
    billetTitre: 'Tu burger a 2 francos',
    billetServi: 'Este burger ya se ha servido.',
    introuvable: 'Reserva no encontrada.',
  },
};

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Code affiché en deux groupes, plus facile à lire au comptoir : K7M2-Q9XP */
export const codeLisible = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
