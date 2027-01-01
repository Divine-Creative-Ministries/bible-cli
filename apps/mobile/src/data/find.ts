/** Finding a verse by what you remember, or a page by a picture of it. The search is @bible-cli/scripture's; `./bible` lends it the phone's packs. */
import './bible';

export * from '@bible-cli/scripture/find';
export { findPage, type PageFound, type Spot } from '@bible-cli/scripture/page';
