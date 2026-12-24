const fs = require('fs');
const path = require('path');

// Runs LAST in predev/prebuild so older layout patch scripts cannot
// restore the status dropdown or the previous header grid.
const file = path.resolve(__dirname, '../src/features/tracking/TrackOrdersPage.tsx');
let source = fs.readFileSync(file, 'utf8');
if (source.includes('className="track-orders-top-controls"')) {
  console.log('Track Orders controls already placed in PageCard header.');
  process.exit(0);
}
const startMarker = '<h1 className="track-header-title"';
const titleAt = source.indexOf(startMarker);
if (titleAt < 0) throw new Error('Track header: title marker not found');
const wrapperAt = source.lastIndexOf('<div className=', titleAt);
const dateAt = source.indexOf('<TrackDateFilter ', titleAt);
if (wrapperAt < 0 || dateAt < 0 || dateAt - titleAt > 9000) throw new Error('Track header: cannot find header boundaries');
const endAt = source.indexOf('/></div>', dateAt);
if (endAt < 0 || endAt - dateAt > 1200) throw new Error('Track header: date component end not found');
const end = endAt + '/></div>'.length;
const header = source.slice(wrapperAt, end);
if (!header.includes('track-orders-inline-header')) {
  const title = header.match(/<h1 className="track-header-title"[\s\S]*?<\/h1>/)?.[0];
  const search = header.match(/<input\b[^>]*\bvalue=\{search\}[\s\S]*?\/>/)?.[0];
  const date = header.match(/<TrackDateFilter\b[\s\S]*?\/>/)?.[0];
  if (!title || !search || !date) throw new Error('Track header: expected heading, search input and date filter');
  const cleanSearch = search.replace(/className="[^"]*"/, 'className="track-orders-inline-search"');
  const replacement = '<div className="track-orders-inline-header">' +
    title + cleanSearch + '<div className="track-orders-inline-date">' + date + '</div></div>';
  source = source.slice(0, wrapperAt) + replacement + source.slice(end);
  fs.writeFileSync(file, source);
}
console.log('Track Orders header: title, search and compact date only.');
