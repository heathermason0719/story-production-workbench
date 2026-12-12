const storyRouteTables = [
  'story_ai_origins',
  'story_route_threads',
  'story_route_plans',
  'story_route_directions',
  'story_route_documents',
  'story_routes',
];

// SQLite removes each table's attached indexes and triggers with the table.
export const dropStoryRouteSchema = ['visual_prep_records',...storyRouteTables].map(table => `DROP TABLE ${table};`).join(' ');

export function withoutStoryRouteFacts(facts) {
  return Object.fromEntries(Object.entries(facts).filter(([table]) => !storyRouteTables.includes(table) && !(table==='visual_prep_records'&&facts[table].length===0)));
}
