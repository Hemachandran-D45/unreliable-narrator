import type { TellKind } from './signalTracker';

export type ReactionKind = TellKind | 'demo';

export type EvidenceTopic = {
  id: string;
  short: string;
  title: string;
  timestamp: string;
  prompt: string;
  alibi: string;
  cleanNote: string;
  rewrittenNote: string;
  reactions: Record<ReactionKind, string>;
};

export type VerdictId = 'charge' | 'clear' | 'confront';

export type VerdictOption = {
  id: VerdictId;
  label: string;
  sublabel: string;
};

export const topics: EvidenceTopic[] = [
  {
    id: 'shift',
    short: 'The Tuesday shift',
    title: 'Tuesday, 11:40 PM',
    timestamp: '23:40 · TIME CLOCK',
    prompt: 'You said you left the pier before the night shift changed. The time clock says otherwise.',
    alibi: 'Mara folds her hands. “That clock has been wrong for months. Ask anyone on the slipway.”',
    cleanNote: 'Mara disputes the time clock. No witness confirmed her departure.',
    rewrittenNote: 'The broken clock is a rehearsed excuse. Someone wanted that hour erased.',
    reactions: {
      pulse: '“Your pulse jumped at Tuesday night. Don’t look at me like I’m the one hiding an hour.”',
      breathing: '“Wait. Why did your breathing just catch on the Tuesday shift? You already decided I was there.”',
      expression: '“Something flickered in your face when I named the clock. I’d say you recognize a bad alibi—or a convenient one.”',
      demo: '“You lingered on the Tuesday shift. Strange how the record starts leaning guilty before anyone proves it.”',
    },
  },
  {
    id: 'ledger',
    short: 'The tide ledger',
    title: 'A page pulled loose',
    timestamp: '23:47 · HARBOR OFFICE',
    prompt: 'A tide height was crossed out in dark ink. You claim you never opened the ledger.',
    alibi: '“I sign for deliveries in the doorway. That doesn’t mean I tear out pages when the rain comes in.”',
    cleanNote: 'Mara had routine access to the ledger, but access alone is not proof.',
    rewrittenNote: 'Routine access just turned into motive. The crossed-out tide looks deliberate now.',
    reactions: {
      pulse: '“Hold on—the ledger set you off. A loose page shouldn’t move your needle unless you want a culprit.”',
      breathing: '“You went shallow right as we opened the tide ledger. Funny how quiet a room gets when someone writes the ending early.”',
      expression: '“That expression gave the ledger more weight than the ink ever had. Careful what your file keeps.”',
      demo: '“Staring at that crossed-out tide again. Notice how the pen starts writing my guilt for you.”',
    },
  },
  {
    id: 'key',
    short: 'The brass key',
    title: 'A key with no door',
    timestamp: '00:08 · LOCKER ROOM',
    prompt: 'The spare office key turned up in your coat pocket. You say someone planted it.',
    alibi: 'She glances toward the one-way glass. “Six people use that coat rack. Ask which one locked up.”',
    cleanNote: 'A spare key was found in Mara’s coat. Chain of custody is unclear.',
    rewrittenNote: 'Six coats doesn’t matter. The key in her pocket feels like the only solid fact left.',
    reactions: {
      pulse: '“The brass key spiked you. Funny—you haven’t even asked who else touched my coat.”',
      breathing: '“Your breathing changed at the key. That’s how people lose track of a chain of custody.”',
      expression: '“One flicker and suddenly the spare key belongs only to me. Check your own handwriting.”',
      demo: '“Funny how a planted key turns ironclad the second the narrator decides you flinched.”',
    },
  },
  {
    id: 'receipt',
    short: 'The dock receipt',
    title: 'Paid in cash',
    timestamp: '00:22 · SOUTH DOCK',
    prompt: 'A cash fuel receipt puts your skiff at the south dock after midnight.',
    alibi: '“That skiff has two names on the hull. You keep reading mine louder than the other.”',
    cleanNote: 'A cash receipt lists the south dock and an unreadable signature.',
    rewrittenNote: 'Unreadable isn’t innocent. The margin just assigned the signature to Mara.',
    reactions: {
      pulse: '“Your pulse rose on a smudge of ink. You still don’t know which owner bought the fuel.”',
      breathing: '“Hear that pause? A half-read receipt is enough when the file wants to close before sunrise.”',
      expression: '“You looked convinced before you even asked about the co-owner. Convenient.”',
      demo: '“An unreadable signature shouldn’t condemn anyone—yet look at what just happened to your notes.”',
    },
  },
  {
    id: 'call',
    short: 'The 11:40 call',
    title: 'A line left open',
    timestamp: '23:40 · SWITCHBOARD',
    prompt: 'The harbor office rang your room at 11:40. Nobody picked up.',
    alibi: '“The switchboard rings all night in a storm. A ringing phone is not a confession.”',
    cleanNote: 'The office called Mara’s room at 11:40. No record shows who placed it.',
    rewrittenNote: 'The unanswered call reads like a warning she was already expecting.',
    reactions: {
      pulse: '“That unanswered call hit your pulse. Still—you haven’t even asked who dialed my room.”',
      breathing: '“Your breath thinned out at the phone line. Silence makes a terrible witness, doesn’t it?”',
      expression: '“You flinched at dead air. That’s all it takes for a story to call it guilt.”',
      demo: '“One unanswered ring, zero callers identified—and somehow the case file just called it a warning.”',
    },
  },
];

export const verdicts: VerdictOption[] = [
  { id: 'charge', label: 'Charge Mara Voss', sublabel: 'Sign the warrant on the file as written' },
  { id: 'clear', label: 'Clear Mara Voss', sublabel: 'Dismiss the ledger case as inconclusive' },
  { id: 'confront', label: 'Confront the Narrator', sublabel: 'Reject the rewritten notes and audit the record' },
];

export function getVerdictOutcome(
  verdict: VerdictId,
  compromisedCount: number,
  liveCount: number,
): { title: string; eyebrow: string; body: string; moral: string } {
  if (verdict === 'confront') {
    return {
      eyebrow: 'RECORD REJECTED',
      title: 'You caught the narrator lying.',
      body: compromisedCount === 0
        ? 'No disputed edit remains, and you still refused to confuse a thin paper trail with proof. Blackwater Pier stays open—and clean.'
        : `You refused to sign a warrant built from ${compromisedCount} rewritten clue${compromisedCount === 1 ? '' : 's'}. In the cold light of the transcript, none of the raw signals proved who opened the ledger.`,
      moral: 'Biometric shifts can heighten a story, never establish truth. What the file called a “tell” was only a script looking for an excuse.',
    };
  }

  if (verdict === 'charge') {
    if (compromisedCount >= 3) {
      return {
        eyebrow: 'WARRANT SIGNED · TAINTED FILE',
        title: 'The notebook got its arrest.',
        body: `You signed Mara Voss’s warrant with ${compromisedCount} of 5 clues rewritten mid-scene (${liveCount} triggered by live signal shifts). The original facts—broken clock, unclear custody, unreadable signature—were never resolved.`,
        moral: 'Notice how fast uncertain evidence felt definitive once the narrator echoed your own timing back at you.',
      };
    }
    return {
      eyebrow: 'WARRANT SIGNED · THIN EVIDENCE',
      title: 'A fast signature on a wet dock.',
      body: compromisedCount > 0
        ? `Even with ${compromisedCount} altered note${compromisedCount === 1 ? '' : 's'}, the harbor file never named the co-owner, the second key holder, or who placed the 11:40 call.`
        : 'No disputed edits remain—yet you still closed the case on circumstantial clues alone. Mara’s co-owner never walked into Room 2.',
      moral: 'A signal didn’t convict her. Certainty did.',
    };
  }

  return {
    eyebrow: 'CASE DISMISSED',
    title: 'Mara walks back into the rain.',
    body: compromisedCount > 0
      ? `You ignored ${compromisedCount} rewritten clue${compromisedCount === 1 ? '' : 's'} and refused to treat a narrator’s accusation as testimony. The tide ledger remains unsolved.`
      : 'With clean notes and no witness on the slipway, there was never enough to hold her. The room stays quiet—and honest.',
    moral: 'A calm reading wouldn’t prove innocence either. Evidence stays outside the sensor.',
  };
}

const leads: Record<string, string> = {
  shift: 'The repair log puts the pier clock twelve minutes fast. At 11:40, Mara still had time to walk home.',
  ledger: 'Under the ink, the tide height matches tomorrow’s forecast. Someone filled the ledger in advance.',
  key: 'The locksmith checks the cut. It opens the radio room, two doors down from the ledger.',
  receipt: 'A second impression on the carbon names the other owner. He paid for the fuel.',
  call: 'The switchboard roll shows a test call to every room. Nobody was warning Mara.',
};

export function sealOutcome(id: string, rewritten: boolean, verdict: VerdictId | null) {
  const lead = leads[id];
  const consequence = verdict === 'charge' ? 'The magistrate returns your warrant for review.'
    : verdict === 'clear' ? 'Mara leaves you a new lead before she goes.'
    : verdict === 'confront' && rewritten ? 'The editor has to retract the accusation.'
    : 'The night clerk follows up on your sealed copy.';
  return consequence + ' ' + lead;
}

type Objection = { options: [string, string]; correct: 0 | 1; reply: string };
export const objections: Record<string, Objection> = {
  shift: { options: ['The clock was disputed.', 'Someone erased an hour.'], correct: 1,
    reply: 'Mara slides you the maintenance slip. "A clock can run fast without an accomplice."' },
  ledger: { options: ['Access proves motive.', 'Mara had routine access.'], correct: 0,
    reply: '"Then charge the entire night shift. We all sign that ledger."' },
  key: { options: ['The key proves exclusive access.', 'The key was in her coat.'], correct: 0,
    reply: '"Six people at that rack. How many did you interview?"' },
  receipt: { options: ['The signature is unclear.', 'Mara signed the receipt.'], correct: 1,
    reply: '"Turn it over. The carbon copy kept what the ink lost."' },
  call: { options: ['The office called at 11:40.', 'The call was a warning.'], correct: 1,
    reply: '"Ask the switchboard how many rooms rang that minute."' },
};
