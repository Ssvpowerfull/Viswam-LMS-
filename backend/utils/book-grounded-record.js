export function bookGroundedMongoFilter(extra = {}) {
  return {
    ...extra,
    $or: [
      { sourceType: 'book_rag' },
      { 'metadata.bookGenerator': true },
      { 'metadata.formatSource': 'bookRag' },
    ],
  };
}
