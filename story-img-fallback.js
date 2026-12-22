/* Shared fallback for story photos. Changes only what is on screen; never writes to the database. */
window.storyImgFallback = function (img) {
  img.onerror = null; // once only: if the placeholder fails too, stop
  img.alt = '423.news';
  img.src = '/423-news-fallback.svg';
};
