import type { FighterId, FighterSpec, NimSettings } from './types';

export type DialogueBeat = 'intro' | 'clash' | 'finisher' | 'exit';

interface PairDialogue {
  intro?: [string, string]; // [speakerA line, speakerB line]
  clash?: string[];
  finisher?: string[];
  exit?: string[];
}

function pairKey(a: FighterId, b: FighterId): string {
  return `${a}::${b}`;
}

const RIVALRY_LINES: Record<string, PairDialogue> = {
  [pairKey('iron_vanguard', 'doctor_doomsday')]: {
    intro: [
      'Same face under the mask, Victor—let’s see if Latverian steel outlasts Mark LXXXV!',
      'A billion-dollar toy worn by an arrogant tinkerer. Kneel before Doom!',
    ],
    clash: [
      'Your armor leaks arc radiation already, Stark!',
      'Wait until my nanotech unravels that medieval cloak, Victor!',
    ],
    finisher: [
      'Time to crack that iron mask wide open—Unibeam full output!',
      'Stark’s legacy ends beneath Latveria’s boot!',
    ],
    exit: [
      'Should have stayed in your castle, Doom. Nobody wears my face better than me.',
    ],
  },
  [pairKey('doctor_doomsday', 'iron_vanguard')]: {
    finisher: ['Your technology bows to sorcery and steel, Stark!'],
    exit: ['Let the world see who the true master of armor truly is.'],
  },
  [pairKey('iron_vanguard', 'vibra_sentinel')]: {
    intro: [
      'Civil War never settled anything, Cap. Let’s finish the argument.',
      'You never knew when to stop building weapons, Tony.',
    ],
    clash: [
      'That shield can’t block a targeted repulsor salvo!',
      'Armor doesn’t make a soldier, Stark!',
    ],
    finisher: ['Sorry, Cap—this ends right here!'],
    exit: ['We were better on the same side, Steve.'],
  },
  [pairKey('vibra_sentinel', 'iron_vanguard')]: {
    finisher: ['Stand down, Tony—for good this time!'],
    exit: ['Next time, listen before you armor up.'],
  },
  [pairKey('spider_man', 'venom')]: {
    intro: [
      'Whoa, Eddie! Still holding a grudge over the black suit?',
      'WE HATE YOU, PARKER! WE WILL RIP THAT MASK OFF YOUR SKULL!',
    ],
    clash: [
      'Try swinging out of a triple-strength web snare, slimeball!',
      'YOUR WEBS SNAP LIKE SILK AGAINST OUR FANGS!',
    ],
    finisher: [
      'Sorry Eddie—Maximum Spider, extra tight!',
    ],
    exit: ['Seriously, man, wash the suit once in a while.'],
  },
  [pairKey('venom', 'spider_man')]: {
    finisher: ['NOW WE FEAST ON THE SPIDER!'],
    exit: ['PARKER IS BROKEN. WE ARE VICTORIOUS!'],
  },
  [pairKey('spider_man', 'iron_vanguard')]: {
    intro: [
      'Uh, Mr. Stark? Are we actually sparring full-power right now?!',
      'Don’t hold back, kid—show me what the Iron Spider reflexes can do!',
    ],
    clash: [
      'Hey! Even the suit AI can’t track me when you’re webbed up!',
      'Nice webs, Pete—too bad Mark LXXXV burns right through them!',
    ],
    finisher: ['Sorry Mr. Stark—I owe you a new arc reactor!'],
    exit: ['Does this mean I keep the suit, Mr. Stark?'],
  },
  [pairKey('thunderclad', 'loki')]: {
    intro: [
      'No more illusions or fake deaths, Loki. Face Mjolnir’s heir!',
      'Always the dull thunder, brother. Let’s see if you catch a ghost!',
    ],
    clash: [
      'Stop hiding behind mirrors and fight like an Asgardian!',
      'Oh dear, did you strike thin air again, Thor?',
    ],
    finisher: ['By Odin’s crown—the trickery ends NOW!'],
    exit: ['You could have stood beside me, brother.'],
  },
  [pairKey('loki', 'thunderclad')]: {
    finisher: ['Look closely, Thor—the throne was always mine!'],
    exit: ['Tell Father that the sharper blade claimed Asgard.'],
  },
  [pairKey('thunderclad', 'thanos')]: {
    intro: [
      'You took half the universe and my brother. This time I aim for the head!',
      'Your rage is loud, Asgardian, yet hollow as your broken realm.',
    ],
    clash: ['Stormbreaker hungers for Titan blood!'],
    finisher: ['FOR ASGARD! FOR EVERYONE YOU TOOK!'],
    exit: ['That was for Heimdall, Loki, and every fallen star.'],
  },
  [pairKey('thanos', 'iron_vanguard')]: {
    intro: [
      'Stark. You are not the only one cursed with knowledge.',
      'Only one of us walks off this battlefield, Grimace!',
    ],
    clash: ['All that bleeding-edge metal for a single drop of blood.'],
    finisher: ['You have my respect, Stark—now fall into dust.'],
    exit: ['Destiny does not negotiate with mortals.'],
  },
  [pairKey('vibra_sentinel', 'winter_soldier')]: {
    intro: [
      'Bucky, don’t let Hydra’s ghost pull that trigger!',
      'Mission parameters locked. Eliminate Captain Rogers.',
    ],
    clash: ['I’m with you till the end of the line, Buck!'],
    finisher: ['I won’t let you hurt yourself anymore, Bucky!'],
    exit: ['You’re James Buchanan Barnes. Remember that.'],
  },
  [pairKey('scarlet_mystic', 'doctor_strange')]: {
    intro: [
      'You bend the rules for yourself, Stephen, and call me the monster!',
      'Wanda, grief is blinding you—step back from the Darkhold!',
    ],
    clash: [
      'Your little portals won’t save you when reality unravels!',
      'Mirror Dimension shackles—contain her chaos!',
    ],
    finisher: ['No more sorcerers. No more lies!'],
    exit: ['You never understood what it cost me, Stephen.'],
  },
  [pairKey('doctor_strange', 'scarlet_mystic')]: {
    finisher: ['By the Vishanti—your chaos is sealed!'],
    exit: ['Forgive me, Wanda. The multiverse could not survive this.'],
  },
  [pairKey('wolverine', 'magneto')]: {
    intro: [
      'Try ripping the adamantium out again, Erik, and I’ll shred that helmet!',
      'Every step you take drags an iron anchor I command, Logan.',
    ],
    clash: ['My bones aren’t yours to bend, Magneto!'],
    finisher: ['Metal bends—but claws still cut bone!'],
    exit: ['Next time, leave mutants out of your war, Erik.'],
  },
  [pairKey('magneto', 'wolverine')]: {
    finisher: ['Foolish beast—carrying metal against the master of magnetism!'],
    exit: ['You were always a weapon waiting to be disarmed, Logan.'],
  },
  [pairKey('wolverine', 'deadpool')]: {
    intro: [
      'Shut your yap for two minutes, Wade, or I’ll feed you your own blades!',
      'Ooh, grumpy badger! Look at our hyper-realistic 3D pores, Logan!',
    ],
    clash: ['Quit regenerating and stay down!'],
    finisher: ['This shuts you up for at least an hour!'],
    exit: ['Silence at last. Thank God.'],
  },
  [pairKey('deadpool', 'wolverine')]: {
    finisher: ['PG-13 my foot—watch this director’s cut finisher, Peanut!'],
    exit: ['Tell Kevin Feige I carried this whole matchup!'],
  },
  [pairKey('black_panther', 'winter_soldier')]: {
    intro: [
      'Wakanda remembers every scar you left, White Wolf.',
      'I’m not that killer anymore, T’Challa—don’t push me.',
    ],
    finisher: ['Bast guides the final strike!'],
    exit: ['Peace is earned in Wakanda, not given.'],
  },
};

export function pickContextualDialogue(
  speaker: FighterSpec,
  opponent: FighterSpec,
  beat: DialogueBeat,
): string {
  const direct = RIVALRY_LINES[pairKey(speaker.id, opponent.id)];
  if (direct) {
    if (beat === 'intro' && direct.intro) return direct.intro[0];
    if (beat === 'clash' && direct.clash?.length) {
      return direct.clash[Math.floor(Math.random() * direct.clash.length)];
    }
    if (beat === 'finisher' && direct.finisher?.length) {
      return direct.finisher[Math.floor(Math.random() * direct.finisher.length)];
    }
    if (beat === 'exit' && direct.exit?.length) {
      return direct.exit[Math.floor(Math.random() * direct.exit.length)];
    }
  }

  // Reverse intro check (if A::B stores B's line at index 1)
  const reverse = RIVALRY_LINES[pairKey(opponent.id, speaker.id)];
  if (beat === 'intro' && reverse?.intro?.[1]) {
    return reverse.intro[1];
  }

  // Dynamic archetype / armor / faction rivalry lines (never the same canned quote!)
  const oppArmored =
    opponent.armorZones.chest === 'metal_armor' || opponent.armorZones.head === 'metal_armor';
  const oppMutant = opponent.faction === 'X-Men';
  const oppCosmic = opponent.powerArchetype === 'cosmic';

  if (beat === 'intro') {
    if (speaker.id === 'magneto' && oppArmored) {
      return `All that ${opponent.title.split('·')[0].trim()} metal belongs to me, ${opponent.name}!`;
    }
    if (speaker.faction === 'Avengers' && opponent.faction === 'Doomsday') {
      return `${opponent.name}, Earth’s Mightiest Heroes stand between you and this world!`;
    }
    if (speaker.faction === 'Doomsday' && opponent.faction === 'Avengers') {
      return `Another broken Avenger steps forward? Let Doomsday claim ${opponent.name}!`;
    }
    if (oppMutant && speaker.faction === 'Doomsday') {
      return `Mutant bravado won’t save you from extinction, ${opponent.name}.`;
    }
    if (oppCosmic) {
      return `Cosmic power means nothing if you bleed on this floor, ${opponent.name}!`;
    }
    return speaker.entranceLine;
  }

  if (beat === 'clash') {
    const clashPool = [
      oppArmored
        ? `Feel those plates cracking, ${opponent.name}? Your shell won’t hold!`
        : `You're bleeding already, ${opponent.name}—stay down!`,
      `${opponent.name}, your guard is crumbling against ${speaker.specialName}!`,
      `I know every flaw in your style, ${opponent.name}!`,
    ];
    return clashPool[Math.floor(Math.random() * clashPool.length)];
  }

  if (beat === 'finisher') {
    return `${speaker.finisherName.toUpperCase()} — THIS ENDS NOW, ${opponent.name}!`;
  }

  // exit
  const exitPool = [
    `${opponent.name} never stood a chance against ${speaker.name}.`,
    `Pick up your broken pride off the floor, ${opponent.name}.`,
    `Another rival felled—${speaker.title} stands undefeated.`,
  ];
  return exitPool[Math.floor(Math.random() * exitPool.length)];
}

export async function generateNimRivalryLine(
  speaker: FighterSpec,
  opponent: FighterSpec,
  beat: DialogueBeat,
  nim: NimSettings,
): Promise<string | null> {
  if (!nim.enabled || !nim.apiKey.trim() || typeof navigator === 'undefined' || !navigator.onLine) {
    return null;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1600);
  try {
    const res = await fetch(nim.endpointUrl, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nim.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: nim.model || 'meta/llama-3.1-8b-instruct',
        max_tokens: 36,
        temperature: 0.78,
        messages: [
          {
            role: 'system',
            content:
              'Write ONE short punchy Marvel fighting-game dialogue line (max 16 words) addressing the opponent’s personal rivalry/issues. Output ONLY the spoken quote, no speaker prefix.',
          },
          {
            role: 'user',
            content: `Speaker: ${speaker.name} (${speaker.title}). Opponent: ${opponent.name} (${opponent.title}). Moment: ${beat}.`,
          },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const line = data.choices?.[0]?.message?.content?.trim().replace(/^["']|["']$/g, '');
    return line && line.length > 4 ? line : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
