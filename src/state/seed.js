/**
 * Explicit sample project: loaded only when the author chooses the demonstration.
 * Runs only when the store has no entities, acts, or scenes.
 */
import { store, countWords } from './store.js';

export function seedIfEmpty() {
  const s = store.state;
  if (Object.keys(s.entities).length || s.acts.length || s.scenes.length) return;

  store.commit(['entities', 'beats', 'scenes', 'meta'], (state) => {
    state.meta.title = 'The Cartographer of Hollow Stars';

    const mira = {
      id: 'ent_seed_mira', kind: 'character', name: 'Mira Cassel',
      summary: 'A star-cartographer who maps constellations that no longer exist.',
      bio: 'Mira grew up in the observatory at Vell, tracing dead light with her mother’s brass instruments. She believes every vanished star leaves a debt in the sky.',
      traits: [{ k: 'Age', v: '31' }, { k: 'Want', v: 'To restore the erased constellation of the Heron' }],
      color: '#c9a227', createdAt: Date.now(),
    };
    const vell = {
      id: 'ent_seed_vell', kind: 'location', name: 'Observatory of Vell',
      summary: 'A cliff-top observatory whose great lens is cracked down the middle.',
      bio: 'Half the dome shows the sky as it is; the cracked half shows the sky as it was.',
      traits: [{ k: 'Region', v: 'The Chalk Coast' }],
      color: '#4f9d8d', createdAt: Date.now(),
    };
    const atlas = {
      id: 'ent_seed_atlas', kind: 'artifact', name: 'The Hollow Atlas',
      summary: 'An atlas whose pages are empty until read under starlight.',
      bio: 'Each page holds one erased constellation. Reading a page aloud costs the reader a memory of equal brightness.',
      traits: [{ k: 'Origin', v: 'Unknown' }],
      color: '#a4689f', createdAt: Date.now(),
    };
    state.entities[mira.id] = mira;
    state.entities[vell.id] = vell;
    state.entities[atlas.id] = atlas;

    state.acts = [
      { id: 'act_seed_1', title: 'Act I — The Cracked Lens' },
      { id: 'act_seed_2', title: 'Act II — Debts of Light' },
      { id: 'act_seed_3', title: 'Act III — The Heron Rises' },
    ];

    const beats = [
      { id: 'beat_seed_1', actId: 'act_seed_1', order: 0, title: 'The missing page', summary: 'Mira finds a page of the Hollow Atlas tucked inside her mother’s star ledger.', entityIds: [mira.id, atlas.id], sceneId: 'scn_seed_1' },
      { id: 'beat_seed_2', actId: 'act_seed_1', order: 1, title: 'The cracked half', summary: 'Through the broken lens, the Heron constellation still burns.', entityIds: [mira.id, vell.id], sceneId: null },
      { id: 'beat_seed_3', actId: 'act_seed_2', order: 0, title: 'First payment', summary: 'Mira reads a page aloud and forgets the sound of her mother’s voice.', entityIds: [mira.id, atlas.id], sceneId: null },
    ];
    beats.forEach((b) => { state.beats[b.id] = b; });

    const openingText = 'The lens had been cracked for eleven years, and still no one at Vell would say the word broken.';
    state.chapters = [{ id: 'ch_seed_1', title: 'Dead Light' }, { id: 'ch_seed_2', title: 'The Ledger' }];
    state.scenes = [
      {
        id: 'scn_seed_1', chapterId: 'ch_seed_1', title: 'Chapter 1 — Dead Light', status: 'draft',
        contentHTML: `<p>${openingText}</p>`,
        wordCount: countWords(openingText),
        notes: [{ id: 'note_seed_1', text: 'Establish the cost of the Atlas earlier — foreshadow the memory debt.', resolved: false, createdAt: Date.now() }],
      },
      {
        id: 'scn_seed_2', chapterId: 'ch_seed_2', title: 'Chapter 2 — The Ledger', status: 'draft',
        contentHTML: '', wordCount: 0, notes: [],
      },
    ];
  });
}
