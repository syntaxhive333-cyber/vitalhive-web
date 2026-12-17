// Desi + everyday food database. Values are approximate per-100g estimates
// for wellness tracking only — not medical/nutrition advice.
// kcalPer100g, protein/carbs/fat in grams per 100g.
export const FOODS = [
  { id: "chicken-biryani", name: "Chicken Biryani", kcalPer100g: 164, protein: 8.5, carbs: 21, fat: 5.2 },
  { id: "beef-biryani", name: "Beef Biryani", kcalPer100g: 178, protein: 9.2, carbs: 20, fat: 6.8 },
  { id: "veg-biryani", name: "Vegetable Biryani", kcalPer100g: 148, protein: 3.8, carbs: 26, fat: 3.4 },
  { id: "pulao", name: "Chicken Pulao", kcalPer100g: 152, protein: 7.6, carbs: 20, fat: 4.6 },
  { id: "roti", name: "Roti / Chapati", kcalPer100g: 297, protein: 9.6, carbs: 56, fat: 3.2 },
  { id: "naan", name: "Naan", kcalPer100g: 310, protein: 9.0, carbs: 52, fat: 6.5 },
  { id: "paratha", name: "Paratha", kcalPer100g: 326, protein: 7.4, carbs: 44, fat: 13.5 },
  { id: "daal", name: "Daal (lentils, cooked)", kcalPer100g: 116, protein: 7.2, carbs: 17, fat: 2.4 },
  { id: "chana", name: "Chana Masala", kcalPer100g: 164, protein: 7.0, carbs: 22, fat: 5.0 },
  { id: "chicken-karahi", name: "Chicken Karahi", kcalPer100g: 185, protein: 16.5, carbs: 4.5, fat: 11.5 },
  { id: "mutton-karahi", name: "Mutton Karahi", kcalPer100g: 230, protein: 15.8, carbs: 4.0, fat: 17.5 },
  { id: "chicken-tikka", name: "Chicken Tikka", kcalPer100g: 165, protein: 24, carbs: 3.5, fat: 6.0 },
  { id: "seekh-kebab", name: "Seekh Kebab (beef)", kcalPer100g: 240, protein: 17, carbs: 5, fat: 17 },
  { id: "haleem", name: "Haleem", kcalPer100g: 145, protein: 8.8, carbs: 14, fat: 6.2 },
  { id: "nihari", name: "Beef Nihari", kcalPer100g: 168, protein: 12.5, carbs: 6, fat: 10.5 },
  { id: "samosa", name: "Samosa (aloo)", kcalPer100g: 308, protein: 5.2, carbs: 38, fat: 14.5 },
  { id: "pakora", name: "Pakora", kcalPer100g: 285, protein: 6.0, carbs: 28, fat: 16.5 },
  { id: "chai", name: "Chai with milk & sugar", kcalPer100g: 52, protein: 1.6, carbs: 7.5, fat: 1.7 },
  { id: "green-tea", name: "Green Tea (unsweetened)", kcalPer100g: 2, protein: 0.1, carbs: 0.4, fat: 0 },
  { id: "lassi-sweet", name: "Sweet Lassi", kcalPer100g: 82, protein: 3.1, carbs: 12, fat: 2.4 },
  { id: "raita", name: "Raita", kcalPer100g: 58, protein: 3.0, carbs: 4.8, fat: 2.8 },
  { id: "aloo-gobi", name: "Aloo Gobi", kcalPer100g: 92, protein: 2.4, carbs: 12, fat: 4.0 },
  { id: "palak-paneer", name: "Palak Paneer", kcalPer100g: 138, protein: 6.8, carbs: 6.5, fat: 9.8 },
  { id: "bhindi", name: "Bhindi Masala", kcalPer100g: 84, protein: 2.0, carbs: 8, fat: 5.0 },
  { id: "white-rice", name: "White Rice (cooked)", kcalPer100g: 130, protein: 2.7, carbs: 28, fat: 0.3 },
  { id: "brown-rice", name: "Brown Rice (cooked)", kcalPer100g: 112, protein: 2.6, carbs: 23.5, fat: 0.9 },
  { id: "egg-boiled", name: "Egg (boiled)", kcalPer100g: 155, protein: 13, carbs: 1.1, fat: 11 },
  { id: "omelette", name: "Omelette", kcalPer100g: 180, protein: 12.5, carbs: 1.6, fat: 13.5 },
  { id: "chicken-breast", name: "Chicken Breast (grilled)", kcalPer100g: 165, protein: 31, carbs: 0, fat: 3.6 },
  { id: "fish-grilled", name: "Fish (grilled)", kcalPer100g: 140, protein: 22, carbs: 0, fat: 5.0 },
  { id: "yogurt", name: "Yogurt / Dahi (plain)", kcalPer100g: 63, protein: 3.5, carbs: 4.7, fat: 3.3 },
  { id: "milk", name: "Milk (whole)", kcalPer100g: 61, protein: 3.2, carbs: 4.8, fat: 3.3 },
  { id: "oats", name: "Oats (cooked porridge)", kcalPer100g: 71, protein: 2.5, carbs: 12, fat: 1.5 },
  { id: "banana", name: "Banana", kcalPer100g: 89, protein: 1.1, carbs: 23, fat: 0.3 },
  { id: "apple", name: "Apple", kcalPer100g: 52, protein: 0.3, carbs: 14, fat: 0.2 },
  { id: "mango", name: "Mango", kcalPer100g: 60, protein: 0.8, carbs: 15, fat: 0.4 },
  { id: "dates", name: "Dates (khajoor)", kcalPer100g: 277, protein: 1.8, carbs: 75, fat: 0.2 },
  { id: "almonds", name: "Almonds", kcalPer100g: 579, protein: 21, carbs: 22, fat: 50 },
  { id: "salad", name: "Mixed Salad", kcalPer100g: 24, protein: 1.2, carbs: 4.2, fat: 0.3 },
  { id: "burger", name: "Beef Burger", kcalPer100g: 250, protein: 13, carbs: 24, fat: 11.5 },
  { id: "pizza", name: "Pizza (cheese)", kcalPer100g: 266, protein: 11, carbs: 33, fat: 10 },
  { id: "fries", name: "French Fries", kcalPer100g: 312, protein: 3.4, carbs: 41, fat: 15 },
  { id: "gulab-jamun", name: "Gulab Jamun", kcalPer100g: 380, protein: 4.0, carbs: 55, fat: 15 },
  { id: "kheer", name: "Kheer", kcalPer100g: 150, protein: 3.6, carbs: 24, fat: 4.2 },
  { id: "honey", name: "Honey", kcalPer100g: 304, protein: 0.3, carbs: 82, fat: 0 },
  { id: "peanut-butter", name: "Peanut Butter", kcalPer100g: 588, protein: 25, carbs: 20, fat: 50 },
];

export function searchFoods(q = "") {
  const query = String(q).trim().toLowerCase();
  if (!query) return FOODS.slice(0, 20);
  const scored = FOODS.map((f) => {
    const name = f.name.toLowerCase();
    let score = -1;
    if (name === query) score = 3;
    else if (name.startsWith(query)) score = 2;
    else if (name.includes(query) || f.id.includes(query.replace(/\s+/g, "-"))) score = 1;
    return { f, score };
  }).filter((x) => x.score >= 0);
  scored.sort((a, b) => b.score - a.score || a.f.name.localeCompare(b.f.name));
  return scored.map((x) => x.f).slice(0, 20);
}

export function findFood(idOrName) {
  if (!idOrName) return null;
  const key = String(idOrName).trim().toLowerCase();
  return FOODS.find((f) => f.id === key || f.name.toLowerCase() === key) || null;
}

export function nutritionFor(food, grams) {
  const g = Math.min(2000, Math.max(1, Number(grams) || 100));
  const k = g / 100;
  return {
    grams: g,
    kcal: Math.round(food.kcalPer100g * k),
    protein: Math.round(food.protein * k * 10) / 10,
    carbs: Math.round(food.carbs * k * 10) / 10,
    fat: Math.round(food.fat * k * 10) / 10,
  };
}
