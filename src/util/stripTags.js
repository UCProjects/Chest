function stripTags(text = '') {
  return `${text}`.replace(/<[^>]*>/g, '');
}

module.exports = stripTags;
