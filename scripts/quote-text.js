// 同一份断句规则供命令行模板与网页画布使用。
function quoteSource(author, book) {
  const title = book.trim().replace(/^《(.*)》$/u, '$1').trim();
  return [author.trim(), title && `《${title}》`].filter(Boolean).join(' ·');
}

function quoteLines(text) {
  const words = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-CN', { granularity: 'word' }) : null;
  return text.trim().replace(/\r\n?|[\u2028\u2029]/g, '\n').split('\n').map(line => {
    const clauses = line.match(/[^，：。；？！]*[，：。；？！]+[”’）】》」』]*|.+$/gu) || [];
    return clauses.map(clause => {
      const parts = [];
      let group = '';
      const tokens = words ? words.segment(clause) : Array.from(clause, segment => ({ segment }));
      for (const { segment, isWordLike } of tokens) {
        group += segment;
        // 让常用连接词和后面的词一起排，避免一行以“不是”等结束。
        if (/^(?:不是|是|与|和|却|但|而|把|被|让|从|对|在)$/u.test(segment)) continue;
        if (isWordLike && group.length > 1 && group.length <= 6) parts.push(group);
        else parts.push(...group);
        group = '';
      }
      if (group) parts.push(group);
      return parts;
    });
  });
}

if (typeof module !== 'undefined') module.exports = { quoteSource, quoteLines };
