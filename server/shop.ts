// Hosts prepared before examples.ts still start the example services by this name.
// Remove it once their timifi-shop unit is replaced. See infrastructure/README.md.
import { serveExamples } from './examples.ts'
if (import.meta.main) serveExamples()
