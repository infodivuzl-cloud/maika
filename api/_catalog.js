// Starting prices and delivery rule. Once the database is set up, prices, stock and delivery
// are changed in the admin (maika.food/admin) and those win over the values here.
const PRODUCTS = {
  'pinni': {name: 'Pinni', pack: '250 g', price: 349},
  'panjiri': {name: 'Panjiri', pack: '250 g', price: 329},
  'til-laddoo': {name: 'Til Laddoo', pack: '250 g', price: 299},
  'dry-fruit-laddoo': {name: 'Dry Fruit Laddoo', pack: '250 g', price: 449},
  'chikki': {name: 'Chikki', pack: '250 g', price: 249}
};

// Delivery: ₹79, free when the order subtotal reaches ₹999.
const DELIVERY = { fee: 79, freeFrom: 999 };

const MAX_QTY = 20;

module.exports = { PRODUCTS, DELIVERY, MAX_QTY };
