# MathDerive

A browser-based symbolic math workbench that shows the rule behind each step. Try x^3 + 2*x^2 - 5*x + 1 in the differentiation view, then follow the power rule through simplification.

Open index.html in a browser. engine.js contains tokenization, parsing, differentiation, integration heuristics and equation-solving routines. app.js connects the engine to the interface. The integration and equation solvers cover selected forms; they are not general-purpose computer algebra systems.
