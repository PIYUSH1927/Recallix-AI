import { retrieve, type Memory } from './memory';

export type Turn = { question: string; topic: string; ids: string[] };

export function answerTurn(
  memories: Memory[],
  history: Turn[],
  question: string,
): Turn {
  const previous = [...history]
    .reverse()
    .find(turn =>
      turn.ids.some(id => memories.some(memory => memory.id === id)),
    );
  const reference =
    /\b(?:first|second|third|fourth|last)\s+(?:result|source|one)\b/i.exec(
      question,
    );
  const more =
    /\b(?:anything else|what else|other (?:ones|results|sources)|more (?:like|about|results))\b/i.test(
      question,
    );
  const detail = question.replace(
    /^(?:(?:and|also)\s+|(?:what|how) about\s+)*/i,
    '',
  );
  const contextual =
    previous &&
    (reference ||
      more ||
      /\b(?:it|its|them|those|this one|that one|that (?:receipt|note|document|purchase|photo)|same (?:one|item))\b|\bthat[?.!]*$/i.test(
        question,
      ) ||
      /^(?:(?:what (?:was|is) )?(?:the )?(?:price|amount|cost|date|warranty)|when(?: was| did I buy)?|where(?: was)?|how much(?: was it)?)[?.!]*$/i.test(
        detail,
      ));
  if (!previous || !contextual) {
    return {
      question,
      topic: question,
      ids: retrieve(memories, question)
        .slice(0, 4)
        .map(item => item.id),
    };
  }
  const prior = previous.ids
    .map(id => memories.find(item => item.id === id))
    .filter((item): item is Memory => !!item);
  const topic = previous.topic;
  if (reference) {
    const positions = ['first', 'second', 'third', 'fourth'];
    const index = reference[0].toLowerCase().startsWith('last')
      ? previous.ids.length - 1
      : positions.indexOf(reference[0].split(/\s+/)[0].toLowerCase());
    const selected = prior.find(item => item.id === previous.ids[index]);
    return { question, topic, ids: selected ? [selected.id] : [] };
  }
  if (more && !/\bmore about\b/i.test(question)) {
    const shown = new Set(
      history.filter(turn => turn.topic === topic).flatMap(turn => turn.ids),
    );
    return {
      question,
      topic,
      ids: retrieve(memories, topic)
        .filter(item => !shown.has(item.id))
        .slice(0, 4)
        .map(item => item.id),
    };
  }
  const matches = retrieve(prior, question);
  return {
    question,
    topic,
    ids: (matches.length ? matches : prior).slice(0, 4).map(item => item.id),
  };
}
