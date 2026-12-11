export type EvidenceTopic = {
  id: string;
  short: string;
  title: string;
  prompt: string;
  alibi: string;
  cleanNote: string;
  rewrittenNote: string;
};

export const topics: EvidenceTopic[] = [
  {
    id: 'shift', short: 'The Tuesday shift', title: 'Tuesday, 11:40 PM',
    prompt: 'You said you left the pier before the night shift changed. The time clock says otherwise.',
    alibi: 'Mara folds her hands. “That clock has been wrong for months. Ask anyone.”',
    cleanNote: 'Mara disputes the time clock. No witness confirmed her departure.',
    rewrittenNote: 'The clock is a convenient excuse. Someone wanted that hour to disappear.',
  },
  {
    id: 'ledger', short: 'The tide ledger', title: 'A page pulled loose',
    prompt: 'A tide height was crossed out in your handwriting. You say you never saw the ledger.',
    alibi: '“I sign for deliveries. That does not mean I read every page in that office.”',
    cleanNote: 'Mara had access to the ledger, but routine access is not proof.',
    rewrittenNote: 'Access becomes opportunity. The crossed-out tide is starting to look deliberate.',
  },
  {
    id: 'key', short: 'The brass key', title: 'A key with no door',
    prompt: 'The spare key was found in your coat. You claim it was planted there.',
    alibi: 'She looks toward the one-way glass. “Then tell me who had my coat.”',
    cleanNote: 'A spare key was found in Mara’s coat. Chain of custody is unclear.',
    rewrittenNote: 'The key in her coat is suddenly the only thing in the room that feels certain.',
  },
  {
    id: 'receipt', short: 'The dock receipt', title: 'Paid in cash',
    prompt: 'A fuel receipt puts your boat at the south dock after midnight.',
    alibi: '“That boat has two owners. You keep forgetting the other one.”',
    cleanNote: 'A cash fuel receipt lists the south dock and an unreadable signature.',
    rewrittenNote: 'Unreadable is not the same as innocent. The notebook makes the signature hers.',
  },
  {
    id: 'call', short: 'The 11:40 call', title: 'A line left open',
    prompt: 'The harbor office called your room at 11:40. Nobody picked up.',
    alibi: '“The phone rang all night. A ringing phone is not a confession.”',
    cleanNote: 'The office called Mara’s room at 11:40. There is no record of who called.',
    rewrittenNote: 'The unanswered call starts to sound like a warning she already understood.',
  },
];

export const reactionLines: Record<string, string> = {
  pulse: '“There. Something changed when we reached {topic}. You want me to believe that means nothing?”',
  breathing: '“You went quiet at {topic}. Funny how the room gets smaller around that part of the story.”',
  expression: '“I saw a flicker when I said {topic}. Or maybe I only saw what I came here expecting.”',
  demo: '“You keep coming back to {topic}. Maybe the clue is in the question—or maybe I’m putting it there.”',
};
