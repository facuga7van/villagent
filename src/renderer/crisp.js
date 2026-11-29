// crisp pixel text (theme.css's #crisp leaves): text on an element that paints its own background goes in a bare span,
// the leaf the filter cuts; on the element itself the background is in the layer, so nothing would be cut
export const bare = (text) => { const s = document.createElement('span'); s.textContent = text; return s; };
