// Starting products and delivery rule. Once the database is set up, products are added and changed in the
// admin (panel.maika.food/products) and those win over the values here.
// category: 'laddoo' (Laddoos & Pinni), 'classic' (Panjiri & Chikki), 'chocolate' (Chocolate) or 'gift' (Gift boxes). ing: the short line on the card.
// Gift boxes: bundle lists the jars inside (each box takes them from stock); orderBy is the last day to order (India time,
// the product leaves the site after it); deliverBy is the latest delivery date a customer can pick.
const PRODUCTS = {
  'pinni': {name: 'Pinni', pack: '250 g', price: 349, category: 'laddoo', ing: 'Atta, desi ghee, gur, dry fruits',
    desc: 'Whole wheat atta roasted slowly in desi ghee, then pressed by hand with gur and dry fruits. The Punjabi winter favourite.'},
  'panjiri': {name: 'Panjiri', pack: '250 g', price: 329, category: 'classic', ing: 'Atta, desi ghee, gond, dry fruits',
    desc: 'A crumbly, toasty mix made in homes every winter. Eat it by the spoon, or stir it into a glass of warm milk.'},
  'til-laddoo': {name: 'Til Laddoo', pack: '250 g', price: 299, category: 'laddoo', ing: 'Til (sesame), gur, desi ghee',
    desc: 'Toasted sesame bound with melted gur and rolled by hand. The Lohri and Makar Sankranti classic.'},
  'dry-fruit-laddoo': {name: 'Dry Fruit Laddoo', pack: '250 g', price: 449, category: 'laddoo', ing: 'Dates, almonds, cashews, desi ghee',
    desc: 'Dates and chopped nuts rolled into rich, chewy laddoos with plenty of crunch.'},
  'chikki': {name: 'Chikki', pack: '250 g', price: 249, category: 'classic', ing: 'Gur, roasted peanuts',
    desc: 'Crunchy gur brittle packed with roasted peanuts, broken into bite-size pieces.'},
  'hazelnut-dragees': {name: 'Hazelnut Dragees', pack: '100 g', price: 520, category: 'chocolate', ing: 'Roasted hazelnut, dark chocolate',
    desc: 'Roasted hazelnut coated with dark chocolate.', soldOut: true},
  'tiramisu-dragees': {name: 'Tiramisu Dragees', pack: '100 g', price: 520, category: 'chocolate', ing: 'Tiramisu, dark chocolate',
    desc: 'Tiramisu coated with dark chocolate.', soldOut: true},
  'lohri-box': {name: 'Lohri Gift Box', pack: '4 jars × 250 g', price: 1299, category: 'gift', image: '/images/products/lohri-box.webp', sort: 0,
    ing: 'Pinni, Panjiri, Dry Fruit Laddoo and Chikki',
    desc: 'All four of our winter sweets, one 250 g jar each, packed in the Maika Winter Box. Order by 8 Jan for delivery by 12 Jan, in time for Lohri.',
    bundle: {'pinni': 1, 'panjiri': 1, 'dry-fruit-laddoo': 1, 'chikki': 1}, orderBy: '2027-01-08', deliverBy: '2027-01-12'}
};
const CATEGORIES = ['laddoo', 'classic', 'chocolate', 'gift'];

// Delivery: ₹79, free when the order subtotal reaches ₹999.
const DELIVERY = { fee: 79, freeFrom: 999 };

const MAX_QTY = 20;

module.exports = { PRODUCTS, CATEGORIES, DELIVERY, MAX_QTY };
