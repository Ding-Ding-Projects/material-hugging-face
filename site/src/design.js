// Inside a design: follows the colours of the page around it, and keeps its example links from leading away.
(function () {
  var h = location.hash, light = h.indexOf('light') > 0, still = h.indexOf('still') > 0;
  if (still) document.documentElement.classList.add('is-still');
  function paint() { var a = document.querySelector('.app'); if (a) { a.classList.toggle('light', light); a.classList.toggle('still', still); } }
  document.addEventListener('DOMContentLoaded', paint);
  addEventListener('message', function (e) { if (e.origin === location.origin && e.source === parent && e.data && typeof e.data.light === 'boolean') { light = e.data.light; paint(); } });
  addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href]'); if (a) e.preventDefault(); });
})();
