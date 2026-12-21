/* Every photo on the site is listed here.
 *
 * A name like 'room-bed' loads images/room-bed.webp (1600 px) and images/room-bed-800.webp (800 px wide, mobile).
 * null = empty "Photo à venir" panel, same size as the final photo.
 *
 * To add a new photo: put the two WebP files in images/, then replace null with the name. Example:
 *     restaurant: 'restaurant',
 * (python -I tools/photos.py makes both files from raw/; add a line to its JOBS list.)
 */
window.PHOTOS = {
  // Restaurant (real photo from the hotel)
  restaurant: 'restaurant',

  // Free Unsplash stand-ins (list + sources in PHOTOS-STOCK.txt). Not the hotel itself.
  exterior:   'stock-welcome-1',    // STOCK — replace with real hotel photo (no building yet: neutral welcome-tea detail)
  reception:  'stock-reception-1',  // STOCK — replace with real hotel photo
  food:       'stock-food-1',       // STOCK — replace with real hotel photo (pondu + fufu)

  // Photos still to come
  hall:       null,
  rooftop:    null,

  // Hero (also written in index.html for speed: the <head> preload and the hero <img>; update them too if you replace it)
  hero: 'hero',

  // Intro section
  intro: 'balcony',

  // Room showcase, in order (every room photo; names starting with 'bath' light up the bathroom list on desktop)
  room: ['hero', 'room-window', 'room-bed', 'room-wardrobe', 'balcony', 'bath-full', 'bath-sink'],

  // Gallery, in order (photo names, or the slot names above)
  // ('hall' and 'rooftop' are left out while the hall & rooftop are not open)
  gallery: ['hero', 'exterior', 'room-wardrobe', 'bath-sink', 'restaurant', 'room-window',
            'balcony', 'food', 'room-bed', 'bath-full', 'reception',
            'stock-food-2',   // STOCK — replace with real hotel photo (grilled fish + plantains)
            'stock-food-3',   // STOCK — replace with real hotel photo (Indian thali)
            'stock-food-4'],  // STOCK — replace with real hotel photo (breakfast)
};
