/* Every photo on the site is listed here.
 *
 * A name like 'room-bed' loads images/room-bed.webp (full size, see `size` below) and images/room-bed-800.webp (800 px wide, mobile).
 * null = empty "Photo à venir" panel, same size as the final photo.
 *
 * To add a new photo: put the two WebP files in images/, then replace null with the name. Example:
 *     restaurant: 'restaurant',
 * (python -I tools/photos.py makes both files from raw/ and prints their size; add a line to its JOBS list.)
 */
window.PHOTOS = {
  // Real photos from the hotel
  restaurant: 'restaurant',
  reception:  'reception',
  exterior:   'exterior',
  team:       'team',

  // Free Unsplash stand-ins (list + sources in PHOTOS-STOCK.txt). Not the hotel itself.
  food:       'stock-food-1',       // STOCK — replace with real hotel photo (pondu + fufu)

  // Photos still to come
  hall:       null,
  rooftop:    null,

  // Hero (also written in index.html for speed: the <head> preload and the hero <img>; update them too if you replace it)
  hero: 'hero',

  // Intro section
  intro: 'reception',

  // Room showcase, in order (every room photo; names starting with 'bath' light up the bathroom list on desktop)
  room: ['hero', 'room-window', 'room-bed', 'room-wardrobe', 'balcony', 'bath-full', 'bath-sink'],

  // Gallery, in order: real photos first, food last (photo names, or the slot names above)
  // ('hall' and 'rooftop' are left out while the hall & rooftop are not open)
  gallery: ['reception', 'exterior', 'hero', 'balcony', 'room-bed', 'room-window', 'room-wardrobe', 'bath-full', 'bath-sink', 'restaurant',
            'food',
            'stock-food-2',   // STOCK — replace with real hotel photo (grilled fish + plantains)
            'stock-food-3',   // STOCK — replace with real hotel photo (Indian thali)
            'stock-food-4'],  // STOCK — replace with real hotel photo (breakfast)
  // How many photos go on each gallery row; each list must add up to the number of photos above
  rows: { wide: [2, 3, 4, 2, 3], narrow: [1, 1, 1, 2, 2, 2, 1, 2, 2] },

  // Real size of images/<name>.webp in pixels: sets the gallery shapes and stops small photos being blown up
  size: {
    reception: [1448, 1086],
    exterior: [1280, 964],
    hero: [2400, 1764],
    balcony: [986, 1600],
    'room-bed': [1600, 1200],
    'room-window': [1600, 1200],
    'room-wardrobe': [1200, 1600],
    'bath-full': [1488, 1600],
    'bath-sink': [1309, 1600],
    restaurant: [1600, 900],
    'stock-food-1': [1600, 1067],
    'stock-food-2': [1584, 1600],
    'stock-food-3': [1600, 1200],
    'stock-food-4': [1434, 1600],
    team: [1536, 748],
  },
};
