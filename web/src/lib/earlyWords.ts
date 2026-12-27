/** What stands in the field and is not in the book yet. */
export const DRAFT_KEY = 'signstory-sample-draft';

/** A script for the page itself: on a slow line a visitor can type before the app is there, and hydration puts the example back. */
export const KEEP_EARLY_WORDS = `addEventListener('input',function(e){if(e.target.matches('.sample-field'))try{localStorage.setItem('${DRAFT_KEY}',e.target.value)}catch(_){}})`;
