/* Shared failed-image handler. Remove broken media instead of inventing a replacement graphic. */
window.storyImgFallback = function (img) {
  if (!img) return;
  img.onerror = null;
  var media = img.closest ? img.closest('picture,figure') : null;
  if (media && media.parentNode) {
    media.parentNode.removeChild(media);
  } else if (img.parentNode) {
    img.parentNode.removeChild(img);
  }
};
