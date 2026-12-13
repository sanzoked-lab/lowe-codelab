/**
 * Lowe CodeLab — offline lesson outline generator.
 *
 * Produces a complete, teacher-ready outline (objectives, concepts, steps with
 * runnable pseudocode, a quiz and a challenge) from a topic string and a level.
 * Templates cover the topics the classroom actually teaches; anything else gets
 * a sensible generic outline rather than an empty lesson.
 */

type LessonLevel = 'beginner' | 'intermediate' | 'advanced';

interface LessonStep {
  heading: string;
  body: string;
  code?: string;
}

interface LessonQuizItem {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}

interface LessonChallenge {
  title: string;
  brief: string;
  starterCode: string;
}

interface LessonOutline {
  title: string;
  summary: string;
  objectives: string[];
  concepts: string[];
  steps: LessonStep[];
  quiz: LessonQuizItem[];
  challenge: LessonChallenge;
}

interface TopicTemplate {
  key: string;
  test: RegExp;
  build: (level: LessonLevel) => LessonOutline;
}

function pick(level: LessonLevel, beginner: string, intermediate: string, advanced: string): string {
  if (level === 'beginner') return beginner;
  if (level === 'intermediate') return intermediate;
  return advanced;
}

const LEVEL_PHRASE: Record<LessonLevel, string> = {
  beginner: 'no prior experience assumed',
  intermediate: 'builds on the basics',
  advanced: 'stretches confident students',
};

function titleCase(text: string): string {
  return text
    .trim()
    .split(/\s+/)
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

const TOPIC_TEMPLATES: TopicTemplate[] = [
  {
    key: 'forLoops',
    test: /for\s*loops?|for-loop|counting loop|times table/i,
    build: (level) => ({
      title: 'FOR Loops: Counting with Control',
      summary: pick(
        level,
        'A FOR loop repeats a block a known number of times. Students see the counter change, predict the output and then write their own counting loop.',
        'A FOR loop repeats a block a known number of times. This lesson connects the counter to the output, then extends it to totals and tables.',
        'A FOR loops repeats a block a known number of times. This lesson examines inclusive ranges, off-by-one errors and nested loops.',
      ),
      objectives: [
        'Recognise a FOR loop and identify its counter, start and end values',
        'Predict how many times a FOR loop body will run',
        'Write a FOR loop that prints a sequence of values',
        pick(
          level,
          'Change a loop to print a different range',
          'Accumulate a running total inside a FOR loop',
          'Explain why nested FOR loops multiply their repetitions',
        ),
      ],
      concepts: ['iteration', 'loop counter', 'ranges', 'off-by-one errors'],
      steps: [
        {
          heading: 'One line, many repetitions',
          body: 'A FOR loop names a counter, gives it a start value and an end value, and repeats until the counter passes the end. The body is the indented block between FOR and ENDFOR.',
          code: 'START\nFOR i = 1 TO 5\n  PRINT i\nENDFOR\nSTOP',
        },
        {
          heading: 'The counter is a variable',
          body: 'The loop variable is an ordinary variable that changes automatically. On the first pass it holds the start value, and on each pass it increases by one until the end value is reached. Both ends are included.',
        },
        {
          heading: 'Predict before you run',
          body: 'Count the passes by listing the values the counter takes. FOR i = 1 TO 5 gives 1, 2, 3, 4 and 5 — five passes, not four. Writing the sequence down turns a guess into a check.',
        },
        {
          heading: 'Accumulate inside the loop',
          body: 'Most useful loops do work on each pass rather than just printing the counter. A total starts before the loop and is updated inside it.',
          code: 'START\nTOTAL = 0\nFOR i = 1 TO 10\n  TOTAL = TOTAL + i\nENDFOR\nPRINT "Total:", TOTAL\nSTOP',
        },
        {
          heading: 'Choose the right range',
          body: 'If you want a table of five values, decide whether that means 0 to 4 or 1 to 5. Writing the first and last expected outputs before the loop avoids the classic off-by-one mistake.',
        },
        {
          heading: pick(level, '', 'Where the total lives', 'Nested loops'),
          body: pick(
            level,
            '',
            'A total must be created before the loop. If TOTAL starts inside the loop it resets on every pass.',
            'Nested FOR loops pair every outer value with every inner value, so the body runs outer × inner times.',
          ),
        },
      ].filter((step) => step.heading.length > 0),
      quiz: [
        {
          question: 'How many values does FOR i = 1 TO 5 print?',
          options: ['4', '5', '6', '1'],
          answerIndex: 1,
          explanation: 'The counter takes the values 1, 2, 3, 4 and 5, so the body runs five times.',
        },
        {
          question: 'Where should a running total be created?',
          options: ['Inside the loop body', 'Before the loop starts', 'After ENDFOR', 'Inside the PRINT line'],
          answerIndex: 1,
          explanation: 'It must exist before the first pass, otherwise it is reset or undefined on each pass.',
        },
        {
          question: 'What does FOR i = 1 TO 3 print?',
          options: ['1 2', '1 2 3', '0 1 2', '3 2 1'],
          answerIndex: 1,
          explanation: 'Both ends are included, so the sequence is 1, 2, 3.',
        },
      ],
      challenge: {
        title: 'Add the numbers 1 to 20',
        brief:
          'Use one FOR loop to add every whole number from 1 to 20. Keep a running total, then print it once after the loop. The answer should be 210.',
        starterCode: 'START\nTOTAL = 0\nFOR i = 1 TO 20\n  // add i to TOTAL\nENDFOR\nPRINT TOTAL\nSTOP',
      },
    }),
  },
  {
    key: 'loops',
    test: /while|loop|iteration|repeat|countdown/i,
    build: (level) => ({
      title: 'Loops That Repeat with WHILE',
      summary: pick(
        level,
        'A WHILE loop repeats while a condition stays true. Students trace a countdown, watch the condition change and learn why the body must update something.',
        'A WHILE loop repeats while a condition stays true. This lesson connects the loop condition to the counter update and introduces trace tables.',
        'A WHILE loop repeats while a condition stays true. This lesson studies termination, guard conditions and the difference between WHILE and FOR.',
      ),
      objectives: [
        'Explain what a WHILE loop checks and when it stops',
        'Trace a WHILE loop and record each value of the counter',
        'Write a loop whose body changes the loop condition',
        pick(
          level,
          'Spot a loop that would never stop',
          'Choose between WHILE and FOR for a given task',
          'Prove that a loop always terminates and count its passes',
        ),
      ],
      concepts: ['iteration', 'loop conditions', 'counters', 'termination'],
      steps: [
        {
          heading: 'Repeat while true',
          body: 'A WHILE loop tests its condition before every pass. If the condition is true the body runs; when it becomes false the loop stops and the program continues after ENDWHILE.',
          code: 'START\nCOUNT = 5\nWHILE COUNT > 0 DO\n  PRINT COUNT\n  COUNT = COUNT - 1\nENDWHILE\nPRINT "Liftoff!"\nSTOP',
        },
        {
          heading: 'Something must change',
          body: 'If nothing inside the loop changes the condition, the loop runs forever. The line COUNT = COUNT - 1 is what eventually makes COUNT > 0 false.',
        },
        {
          heading: 'Trace it on paper',
          body: 'Make a table with one row per pass: the pass number, the value of COUNT and what is printed. Tracing two passes is usually enough to see the pattern and the stopping value.',
        },
        {
          heading: 'WHILE or FOR?',
          body: 'Use FOR when the number of passes is known in advance, and WHILE when the loop should run until something happens, such as the user typing the right password.', code: 'START\nINPUT NUMBER\nWHILE NUMBER > 10 DO\n  PRINT "Too big"\n  INPUT NUMBER\nENDWHILE\nSTOP',
        },
        {
          heading: pick(level, '', 'Zero-pass loops', 'Termination'),
          body: pick(
            level,
            '',
            'A WHILE loop may run zero times if its condition is false at the start. That is correct behaviour, not a bug.',
            'Every WHILE loop needs a variant: a value that moves monotonically toward making the condition false.',
          ),
        },
      ].filter((step) => step.heading.length > 0),
      quiz: [
        {
          question: 'What makes a WHILE loop stop?',
          options: ['The ENDWHILE keyword', 'Its condition becoming false', 'Running for ten seconds', 'The PRINT statement'],
          answerIndex: 1,
          explanation: 'The condition is re-checked before each pass; when it is false the loop ends.',
        },
        {
          question: 'What is printed by COUNT = 3; WHILE COUNT > 0; PRINT COUNT; COUNT = COUNT - 1?',
          options: ['3 2 1', '3 2 1 0', '1 2 3', '3'],
          answerIndex: 0,
          explanation: 'It prints 3, 2 and 1, then COUNT becomes 0 and the condition is false.',
        },
        {
          question: 'Which loop can run zero times?',
          options: ['A FOR loop', 'A WHILE loop whose condition starts false', 'No loop can', 'Only a nested loop'],
          answerIndex: 1,
          explanation: 'WHILE checks first, so a false condition skips the body entirely.',
        },
      ],
      challenge: {
        title: 'Keep asking until the answer is correct',
        brief:
          'Store the answer 7. Keep asking for a guess until the user gets it right, printing "Too low" or "Too high" for wrong guesses, then print "Correct!" when it matches.',
        starterCode: 'START\nSECRET = 7\nINPUT GUESS\nWHILE GUESS != SECRET DO\n  // print a clue and ask again\nENDWHILE\nPRINT "Correct!"\nSTOP',
      },
    }),
  },
  {
    key: 'variables',
    test: /variab|assign|data type|naming/i,
    build: (level) => ({
      title: 'Variables: Naming and Storing Values',
      summary: pick(
        level,
        'Variables are labelled boxes that hold values while a program runs. Students create, read and update them, and trace their values line by line.',
        'Variables are labelled boxes that hold values while a program runs. This lesson links assignment, data types and readable naming.',
        'Variables are labelled boxes that hold values while a program runs. This lesson examines scope, mutation and the difference between assignment and equality.',
      ),
      objectives: [
        'Create a variable with a meaningful name and a starting value',
        'Read a stored value later in the program',
        'Update a variable using its own previous value',
        pick(
          level,
          'Trace a variable value through three assignments',
          'Choose a suitable data type for each value',
          'Explain scope and why a name is only visible inside its block',
        ),
      ],
      concepts: ['variables', 'assignment', 'data types', 'expressions'],
      steps: [
        {
          heading: 'A name for a value',
          body: 'A variable is a name attached to a value. You create it with an assignment: the name on the left, an equals sign, and the value on the right.',
          code: 'START\nSCORE = 0\nPRINT "Score:", SCORE\nSTOP',
        },
        {
          heading: 'Assignment is not a question',
          body: 'In pseudocode a single = means "store this value". It is not a comparison. Comparisons use = inside a condition and are read as a question, as in IF SCORE = 10 THEN.',
        },
        {
          heading: 'Update using the old value',
          body: 'The right side is calculated before the new value is stored. So LIVES = LIVES - 1 reads the old value, subtracts one and puts the result back in the same box.',
          code: 'START\nLIVES = 3\nLIVES = LIVES - 1\nPRINT LIVES\nSTOP',
        },
        {
          heading: 'Names carry meaning',
          body: 'TOTAL, SCORE and PRICE explain themselves. Names like X1 and A save a few keystrokes but cost every reader time. A good name describes what the value means, not just its type.',
        },
        {
          heading: 'Types affect behaviour',
          body: pick(
            level,
            'Numbers and text behave differently. 2 + 3 is 5, while "2" + "3" is "23" because text is joined rather than added.',
            'A whole number, a decimal and a piece of text are different types. Mixing them can silently change the answer, so choose the type that matches the data.',
            'Types are a contract. Mixing a number and text may convert one side implicitly and hide a bug, so decide on a type per variable and keep it.',
          ),
        },
      ],
      quiz: [
        {
          question: 'After X = 4 and X = X + 3, what is X?',
          options: ['4', '7', '3', '10'],
          answerIndex: 1,
          explanation: 'The old value 4 is used on the right, giving 7, which is then stored back in X.',
        },
        {
          question: 'Which name best describes a player score?',
          options: ['S', 'SCORE', 'VALUE1', 'PLAYER_SCORE'],
          answerIndex: 3,
          explanation: 'PLAYER_SCORE says what the value means and whose score it is.',
        },
        {
          question: 'What does the = in AGE = 12 do?',
          options: ['Compares AGE with 12', 'Stores 12 in AGE', 'Adds 12 to AGE', 'Prints AGE'],
          answerIndex: 1,
          explanation: 'On its own line, = is assignment: the value on the right is stored in the name on the left.',
        },
      ],
      challenge: {
        title: 'Build a score board',
        brief:
          'Start a score at 0. Add 10 points, then add 5 more, then subtract 3. Print the score after each change so the class can follow it.',
        starterCode: 'START\nSCORE = 0\n// add 10, then 5, then subtract 3\nPRINT SCORE\nSTOP',
      },
    }),
  },
  {
    key: 'io',
    test: /input|output|print|read|display|i\/o|user/i,
    build: (level) => ({
      title: 'Input and Output: Talking to the User',
      summary: pick(
        level,
        'Programs become interactive when they read values and show results. Students use INPUT and PRINT and learn what a prompt is for.',
        'Programs become interactive when they read values and show results. This lesson covers INPUT, PRINT, prompts and formatting the answer.',
        'Programs become interactive when they read values and show results. This lesson treats input as untrusted data that must be validated and formatted.',
      ),
      objectives: [
        'Read a value from the user with INPUT and store it in a variable',
        'Display a value and a label with PRINT',
        'Explain why the order of input and output matters',
        pick(
          level,
          'Add a friendly prompt before each input',
          'Format output so the numbers are understandable',
          'Validate input and handle unexpected values',
        ),
      ],
      concepts: ['input', 'output', 'prompts', 'data flow'],
      steps: [
        {
          heading: 'Ask, then read',
          body: 'INPUT waits for the user to type a value and stores it in the named variable. The program pauses on that line until the value arrives.',
          code: 'START\nNAME = ""\nINPUT NAME\nPRINT "Hello, ", NAME\nSTOP',
        },
        {
          heading: 'Print with a label',
          body: 'A bare number is hard to read. PRINT can show text and values together, separated by commas, so the output explains itself.',
          code: 'START\nINPUT PRICE\nPRINT "The price is", PRICE\nSTOP',
        },
        {
          heading: 'Order matters',
          body: 'A variable must be read before it is used. If PRINT comes before INPUT, the value does not exist yet and the program will fail or show garbage.',
        },
        {
          heading: 'One input at a time',
          body: 'Each INPUT consumes one value. Two inputs need two values in the right order, which is why the order in the test data must match the order of the prompts.',
        },
        {
          heading: pick(level, '', 'Text is not a number', 'Guarding the input'),
          body: pick(
            level,
            '',
            'Text typed by the user is not automatically a number. If you need arithmetic, make sure the value is converted to a number.',
            'Input can be empty, negative or huge. A guard clause that checks the range before the calculation is cheaper than debugging later.',
          ),
        },
      ].filter((step) => step.heading.length > 0),
      quiz: [
        {
          question: 'Which statement reads a value from the user?',
          options: ['PRINT TOTAL', 'INPUT TOTAL', 'START', 'TOTAL = 0'],
          answerIndex: 1,
          explanation: 'INPUT reads one value and stores it in the given variable.',
        },
        {
          question: 'Why add a prompt before INPUT?',
          options: ['It makes the program faster', 'It tells the user what to type', 'It changes the data type', 'It is required by the parser'],
          answerIndex: 1,
          explanation: 'A prompt is a PRINT line that explains what the program is waiting for.',
        },
        {
          question: 'What happens if PRINT comes before INPUT?',
          options: ['The value is printed from memory', 'The variable has no value yet', 'The program asks twice', 'Nothing, order never matters'],
          answerIndex: 1,
          explanation: 'The variable is created by INPUT, so using it earlier has no value to show.',
        },
      ],
      challenge: {
        title: 'Greeting card',
        brief:
          'Read a name and a favourite colour, then print one sentence that uses both values, such as "Amina likes blue".',
        starterCode: 'START\nNAME = ""\nCOLOUR = ""\nINPUT NAME\nINPUT COLOUR\n// print one friendly sentence\nSTOP',
      },
    }),
  },
  {
    key: 'selection',
    test: /if|else|condition|selection|branch|decision/i,
    build: (level) => ({
      title: 'Branching with IF and ELSE',
      summary: pick(
        level,
        'Programs make decisions by testing conditions. Students write IF and ELSE blocks, predict which branch runs and combine conditions with AND.',
        'Programs make decisions by testing conditions. This lesson compares values, chooses branches and builds a complete decision chain.',
        'Programs make decisions by testing conditions. This lesson examines nested branches, boundary values and conditions that are mutually exclusive.',
      ),
      objectives: [
        'Write an IF block with a condition and a body',
        'Add ELSE and ELSE IF to handle alternative cases',
        'Predict which branch runs for a given input',
        pick(
          level,
          'Use = and > correctly in conditions',
          'Combine two conditions with AND or OR',
          'Order branches so every input lands in exactly one case',
        ),
      ],
      concepts: ['selection', 'conditions', 'comparison operators', 'boolean logic'],
      steps: [
        {
          heading: 'Test one condition',
          body: 'An IF statement asks a true/false question. When the answer is true, the indented block runs; when it is false, the program skips to the matching ENDIF.',
          code: 'START\nINPUT AGE\nIF AGE >= 18 THEN\n  PRINT "Adult"\nENDIF\nSTOP',
        },
        {
          heading: 'Add the alternative',
          body: 'ELSE runs when the condition is false. Exactly one of the two blocks runs, never both.',
          code: 'START\nINPUT N\nIF N % 2 = 0 THEN\n  PRINT "Even"\nELSE\n  PRINT "Odd"\nENDIF\nSTOP',
        },
        {
          heading: 'Chain more cases',
          body: 'ELSE IF checks another condition only when the earlier ones were false. The order matters: put the most specific or strongest condition first.',
          code: 'START\nINPUT SCORE\nIF SCORE >= 90 THEN\n  PRINT "A"\nELSE IF SCORE >= 70 THEN\n  PRINT "B"\nELSE\n  PRINT "Try again"\nENDIF\nSTOP',
        },
        {
          heading: 'Compare carefully',
          body: 'A single = inside a condition means equality, while == is also accepted in many languages. Mixing assignment and comparison is one of the most common beginner bugs.',
        },
        {
          heading: 'Boundary values',
          body: pick(
            level,
            'Test the exact values in your conditions: 90, 89 and 70 should each take the branch you expect.',
            'A boundary value is the number in the condition itself. Test it, one below it and one above it to be sure the comparison is not off by one.',
            'Branches should be mutually exclusive and cover every input. A missing final ELSE is how impossible values silently do nothing.',
          ),
        },
      ],
      quiz: [
        {
          question: 'When does an ELSE block run?',
          options: ['Always, after the IF block', 'Only when the IF condition is false', 'Only when the IF condition is true', 'Only inside a loop'],
          answerIndex: 1,
          explanation: 'IF and ELSE are mutually exclusive: exactly one path runs.',
        },
        {
          question: 'What is printed when N = 7 runs through IF N % 2 = 0 THEN PRINT "Even" ELSE PRINT "Odd"?',
          options: ['Even', 'Odd', '7', 'Nothing'],
          answerIndex: 1,
          explanation: '7 % 2 is 1, so the condition is false and the ELSE branch prints Odd.',
        },
        {
          question: 'Why does the order of ELSE IF branches matter?',
          options: ['It does not', 'The first true branch wins', 'The last true branch wins', 'All true branches run'],
          answerIndex: 1,
          explanation: 'Once a branch is taken, the rest of the chain is skipped, so the strongest condition should come first.',
        },
      ],
      challenge: {
        title: 'Ticket price',
        brief:
          'Read an age and print a price: under 5 is free, 5 to 17 costs 8, and 18 or older costs 12. Use IF and ELSE IF so every age gets exactly one price.',
        starterCode: 'START\nINPUT AGE\nIF AGE < 5 THEN\n  PRINT 0\n// add the other cases\nENDIF\nSTOP',
      },
    }),
  },
  {
    key: 'functions',
    test: /function|procedure|method|parameter|return/i,
    build: (level) => ({
      title: 'Functions: Reusable Blocks of Logic',
      summary: pick(
        level,
        'Functions give a name to a piece of logic. Students define a function, pass a value in, return a result and call it from the main program.',
        'Functions give a name to a piece of logic. This lesson covers parameters, return values and removing duplicated code.',
        'Functions give a name to a piece of logic. This lesson examines parameters by value, pure functions and composing small functions into larger ones.',
      ),
      objectives: [
        'Define a function with a name, parameters and a body',
        'Return a value with RETURN and use it at the call site',
        'Call the same function more than once with different arguments',
        pick(
          level,
          'Explain what a parameter is for',
          'Replace repeated code with a function',
          'Build a small function library with clear contracts',
        ),
      ],
      concepts: ['functions', 'parameters', 'return values', 'reuse'],
      steps: [
        {
          heading: 'Bundle logic under a name',
          body: 'A function groups statements so they can be run by name. Defining it does not run it; the body waits until a call happens.',
          code: 'START\nINPUT N\nPRINT SQUARE(N)\nSTOP\n\nFUNCTION SQUARE(X)\n  RETURN X * X\nENDFUNCTION',
        },
        {
          heading: 'Parameters are inputs',
          body: 'The name in the brackets is a parameter: a local variable that receives whatever the caller passes. SQUARE(5) puts 5 into X for that call only.',
        },
        {
          heading: 'RETURN sends a value back',
          body: 'RETURN ends the function immediately and hands the value to the caller. Without a RETURN, the function does its work but gives nothing back.',
        },
        {
          heading: 'Call it again',
          body: 'The point of a function is reuse. Calling SQUARE three times with different values runs the same tested logic without copying it.',
          code: 'START\nPRINT SQUARE(3)\nPRINT SQUARE(7)\nPRINT SQUARE(12)\nSTOP\n\nFUNCTION SQUARE(X)\n  RETURN X * X\nENDFUNCTION',
        },
        {
          heading: pick(level, '', 'One job per function', 'Pure functions'),
          body: pick(
            level,
            '',
            'A function should do one job. If its name needs the word "and", it probably wants to be two functions.',
            'A pure function depends only on its parameters and returns the same result for the same input, which makes it easy to test.',
          ),
        },
      ].filter((step) => step.heading.length > 0),
      quiz: [
        {
          question: 'What does RETURN do?',
          options: [
            'Prints the value to the screen',
            'Ends the function and hands a value back to the caller',
            'Restarts the function',
            'Declares a new variable',
          ],
          answerIndex: 1,
          explanation: 'RETURN leaves the function and gives the result back to whoever called it.',
        },
        {
          question: 'What is X in FUNCTION SQUARE(X)?',
          options: ['A loop counter', 'A parameter holding the caller value', 'A global constant', 'The function name'],
          answerIndex: 1,
          explanation: 'X is a parameter; it receives the argument supplied by the call.',
        },
        {
          question: 'Why use functions?',
          options: ['They make every program shorter', 'They let you reuse tested logic and name your intent', 'They are required by Python', 'They remove the need for input'],
          answerIndex: 1,
          explanation: 'Reuse and clarity: fix the logic once, call it everywhere.',
        },
      ],
      challenge: {
        title: 'Write a DOUBLE function',
        brief:
          'Define DOUBLE(N) that returns N × 2. Read a number, call the function and print the result. Then call it a second time with a different value.',
        starterCode: 'START\nINPUT N\n// call DOUBLE and print the result\nSTOP\n\nFUNCTION DOUBLE(N)\n  // return double of N\nENDFUNCTION',
      },
    }),
  },
  {
    key: 'arrays',
    test: /array|list|index|collection/i,
    build: (level) => ({
      title: 'Arrays: Many Values, One Name',
      summary: pick(
        level,
        'An array stores many values under one name, reached by an index. Students create a list, read elements and walk through it with a loop.',
        'An array stores many values under one name, reached by an index. This lesson covers traversal, totals and finding a maximum.',
        'An array stores many values under one name, reached by an index. This lesson examines indexing, bounds and linear-time traversal patterns.',
      ),
      objectives: [
        'Create an array and read an element by its index',
        'Explain why indexing starts at 0',
        'Traverse every element with a FOR loop',
        pick(
          level,
          'Avoid an index that is too large',
          'Compute a total or a maximum from an array',
          'Analyse traversal as O(n) and avoid repeated passes',
        ),
      ],
      concepts: ['arrays', 'indexing', 'traversal', 'bounds'],
      steps: [
        {
          heading: 'One name, many values',
          body: 'Square brackets create an array. Each value has a position called an index, and the whole collection lives in one variable.',
          code: 'START\nSCORES = [72, 85, 91]\nPRINT SCORES[0]\nPRINT SCORES[2]\nSTOP',
        },
        {
          heading: 'Indexing starts at 0',
          body: 'The first element is at index 0, so an array of three elements has valid indices 0, 1 and 2. Index 3 is out of bounds and stops the program.',
        },
        {
          heading: 'Walk the array with a loop',
          body: 'A FOR loop from 0 to length - 1 visits every position exactly once. That pattern is the backbone of totals, searches and maximums.',
          code: 'START\nNUMBERS = [4, 8, 15, 16, 23, 42]\nTOTAL = 0\nFOR i = 0 TO 5\n  TOTAL = TOTAL + NUMBERS[i]\nENDFOR\nPRINT "Total:", TOTAL\nSTOP',
        },
        {
          heading: 'Track a best value',
          body: 'Start with the first element as the best, then compare every later element and replace the best when you find something larger.',
          code: 'START\nNUMBERS = [12, 45, 7, 33, 28]\nLARGEST = NUMBERS[0]\nFOR i = 1 TO 4\n  IF NUMBERS[i] > LARGEST THEN\n    LARGEST = NUMBERS[i]\n  ENDIF\nENDFOR\nPRINT LARGEST\nSTOP',
        },
        {
          heading: pick(level, '', 'The cost of a traversal', 'Nested traversals'),
          body: pick(
            level,
            '',
            'A traversal is O(n): doubling the number of elements roughly doubles the work.',
            'Two nested traversals are O(n²). If a task needs many lookups, a different structure may be the better lesson.',
          ),
        },
      ].filter((step) => step.heading.length > 0),
      quiz: [
        {
          question: 'In [10, 20, 30], what is index 1?',
          options: ['10', '20', '30', '1'],
          answerIndex: 1,
          explanation: 'Indexing starts at 0, so index 1 holds 20.',
        },
        {
          question: 'What is the last valid index of a list with 6 elements?',
          options: ['6', '5', '0', '7'],
          answerIndex: 1,
          explanation: 'Indices run from 0 to length - 1, so six elements end at index 5.',
        },
        {
          question: 'Which loop visits every element once?',
          options: ['FOR i = 1 TO 5 when the list has 5 items', 'FOR i = 0 TO 4 when the list has 5 items', 'FOR i = 0 TO 5 when the list has 5 items', 'WHILE TRUE'],
          answerIndex: 1,
          explanation: 'A five-element array has valid indices 0 to 4, so 0 TO 4 visits each exactly once.',
        },
      ],
      challenge: {
        title: 'Maximum of a list',
        brief:
          'The list NUMBERS is provided. Find and print the largest value using a loop, without using a built-in maximum function.',
        starterCode: 'START\nNUMBERS = [12, 45, 7, 33, 28]\nLARGEST = NUMBERS[0]\nFOR i = 1 TO 4\n  // compare and update LARGEST\nENDFOR\nPRINT LARGEST\nSTOP',
      },
    }),
  },
  {
    key: 'recursion',
    test: /recurs/i,
    build: (level) => ({
      title: 'Recursion: A Function That Calls Itself',
      summary: pick(
        level,
        'Recursion solves a problem by calling the same function on a smaller input. Students trace a base case and one recursive call.',
        'Recursion solves a problem by calling the same function on a smaller input. This lesson connects the base case to the call stack and compares recursion with loops.',
        'Recursion solves a problem by calling the same function on a smaller input. This lesson examines base cases, stack depth and when recursion is clearer than iteration.',
      ),
      objectives: [
        'Identify the base case that stops a recursive function',
        'Trace a recursive call one level at a time',
        'Write a recursive function with a smaller argument each call',
        pick(
          level,
          'Explain why recursion needs a base case',
          'Convert a simple loop into a recursive function',
          'Explain stack growth and the risk of deep recursion',
        ),
      ],
      concepts: ['recursion', 'base cases', 'call stack', 'decomposition'],
      steps: [
        {
          heading: 'A function that calls itself',
          body: 'A recursive function solves a small piece of the problem and then calls itself on a smaller version. The calls stack up until the base case is reached.',
          code: 'START\nINPUT N\nPRINT FACTORIAL(N)\nSTOP\n\nFUNCTION FACTORIAL(N)\n  IF N <= 1 THEN\n    RETURN 1\n  ENDIF\n  RETURN N * FACTORIAL(N - 1)\nENDFUNCTION',
        },
        {
          heading: 'The base case stops the chain',
          body: 'The base case is the smallest input that can be answered without another call. For factorial, FACTORIAL(1) returns 1. Without a base case the calls never stop.',
        },
        {
          heading: 'Each call must get smaller',
          body: 'The argument must move toward the base case on every call. FACTORIAL(N - 1) shrinks by one, so the chain is guaranteed to reach 1.',
        },
        {
          heading: 'Unwinding the stack',
          body: 'After the base case returns, each waiting call multiplies its own N by the result from the call below. The answer is assembled on the way back out.',
        },
        {
          heading: pick(level, '', 'Recursion versus loops', 'Stack depth'),
          body: pick(
            level,
            '',
            'Recursion and loops can solve the same problems. Recursion is often shorter; a loop often uses less memory.',
            'Every pending call uses stack space, so deep recursion can overflow. Tail recursion or an explicit loop avoids that risk.',
          ),
        },
      ].filter((step) => step.heading.length > 0),
      quiz: [
        {
          question: 'What is the base case of a recursive factorial?',
          options: ['N = 100', 'N <= 1 returning 1', 'RETURN N * FACTORIAL(N - 1)', 'STOP'],
          answerIndex: 1,
          explanation: 'The base case is the smallest input, answered without another call.',
        },
        {
          question: 'What happens if a recursive function has no base case?',
          options: ['It returns 0', 'It calls itself until the program runs out of resources', 'It runs faster', 'It becomes a loop'],
          answerIndex: 1,
          explanation: 'Nothing stops the chain, so the calls continue until a stack or step limit is hit.',
        },
        {
          question: 'Why must the argument get smaller?',
          options: ['To make the code shorter', 'So the calls eventually reach the base case', 'Because parameters are local', 'To avoid printing'],
          answerIndex: 1,
          explanation: 'Progress toward the base case is what guarantees the recursion terminates.',
        },
      ],
      challenge: {
        title: 'Recursive power',
        brief:
          'Write POWER(BASE, EXPONENT) recursively: anything to the power 0 is 1, otherwise multiply BASE by POWER(BASE, EXPONENT - 1). Test it with 2 and 5.',
        starterCode: 'START\nINPUT BASE\nINPUT EXPONENT\nPRINT POWER(BASE, EXPONENT)\nSTOP\n\nFUNCTION POWER(BASE, EXPONENT)\n  // base case and recursive case\nENDFUNCTION',
      },
    }),
  },
  {
    key: 'sorting',
    test: /sort|bubble|merge|quick/i,
    build: (level) => ({
      title: 'Sorting: Putting Values in Order',
      summary: pick(
        level,
        'Sorting arranges values from smallest to largest. Students follow a bubble sort pass by pass and see why swapping neighbours eventually orders the whole list.',
        'Sorting arranges values from smallest to largest. This lesson traces bubble sort, counts comparisons and connects the nested loops to O(n²).',
        'Sorting arranges values from smallest to largest. This lesson analyses bubble sort, discusses why faster algorithms exist and compares O(n²) with O(n log n).',
      ),
      objectives: [
        'Explain what it means for a list to be sorted',
        'Trace one pass of a neighbour-comparison sort',
        'Swap two array elements using a temporary variable',
        pick(
          level,
          'Predict the list after one pass',
          'Count how many comparisons a full sort needs',
          'Explain why nested loops make bubble sort O(n²)',
        ),
      ],
      concepts: ['sorting', 'comparison', 'swapping', 'quadratic time'],
      steps: [
        {
          heading: 'What sorting means',
          body: 'A list is sorted when every element is no larger than the one after it. Sorting is a rearrangement, so no values are created or lost.',
        },
        {
          heading: 'Compare neighbours',
          body: 'Bubble sort walks the list comparing pairs. If the left value is larger, the two swap. After one full pass the largest value has bubbled to the end.',
          code: 'START\nNUMBERS = [5, 2, 9, 1]\nN = 4\nFOR j = 0 TO N - 2\n  IF NUMBERS[j] > NUMBERS[j + 1] THEN\n    TEMP = NUMBERS[j]\n    NUMBERS[j] = NUMBERS[j + 1]\n    NUMBERS[j + 1] = TEMP\n  ENDIF\nENDFOR\nPRINT "After one pass: ", NUMBERS\nSTOP',
        },
        {
          heading: 'Swap with a temporary',
          body: 'Directly writing A = B overwrites the value you still need. A third variable holds the first value for one moment: TEMP = A, A = B, B = TEMP.',
        },
        {
          heading: 'Repeat for each position',
          body: 'One pass fixes one position. Wrapping the pass in an outer loop sorts the whole list, and the inner range can shrink by one each time because the end is already correct.',
          code: 'START\nNUMBERS = [5, 2, 9, 1]\nN = 4\nFOR i = 1 TO N - 1\n  FOR j = 0 TO N - i - 1\n    IF NUMBERS[j] > NUMBERS[j + 1] THEN\n      TEMP = NUMBERS[j]\n      NUMBERS[j] = NUMBERS[j + 1]\n      NUMBERS[j + 1] = TEMP\n    ENDIF\n  ENDFOR\nENDFOR\nPRINT "Sorted: ", NUMBERS\nSTOP',
        },
        {
          heading: 'The cost of sorting',
          body: pick(
            level,
            'The loops mean many comparisons. For a short classroom list that is fine, and it makes the algorithm easy to see.',
            'For n elements the nested loops make roughly n² comparisons, so doubling the list makes the work about four times larger.',
            'Bubble sort is O(n²) time and O(1) extra space. Merge sort trades space for O(n log n) time, which matters as n grows.',
          ),
        },
      ],
      quiz: [
        {
          question: 'After one bubble-sort pass over [5, 2, 9, 1], what is the last element?',
          options: ['1', '5', '9', '2'],
          answerIndex: 2,
          explanation: 'The largest value, 9, bubbles to the end of the list after one pass.',
        },
        {
          question: 'Why does a swap need a temporary variable?',
          options: ['It makes the code longer', 'It preserves a value that would otherwise be overwritten', 'It sorts faster', 'It creates an array'],
          answerIndex: 1,
          explanation: 'Without TEMP, the first assignment destroys the value needed for the second.',
        },
        {
          question: 'What is the time complexity of bubble sort?',
          options: ['O(1)', 'O(n)', 'O(n²)', 'O(log n)'],
          answerIndex: 2,
          explanation: 'The nested loops give about n × n comparisons in the worst case.',
        },
      ],
      challenge: {
        title: 'Sort three numbers',
        brief:
          'Read three numbers and print them from smallest to largest using only comparisons and swaps. Try every ordering of the three values to check your logic.',
        starterCode: 'START\nINPUT A\nINPUT B\nINPUT C\n// sort the three values with swaps\nPRINT A, B, C\nSTOP',
      },
    }),
  },
  {
    key: 'searching',
    test: /search|linear|binary|find/i,
    build: (level) => ({
      title: 'Searching: Finding a Value',
      summary: pick(
        level,
        'Searching answers "is this value in the list, and where?". Students scan a list with a loop and record whether the target was found.',
        'Searching answers "is this value in the list, and where?". This lesson traces linear search, records the position and compares it with binary search.',
        'Searching answers "is this value in the list, and where?". This lesson contrasts O(n) linear search with O(log n) binary search and the sorted-data requirement.',
      ),
      objectives: [
        'Explain the difference between finding a value and finding its position',
        'Trace a linear search with a found flag',
        'Write a loop that stops when the target is found',
        pick(
          level,
          'Predict whether a target will be found',
          'Return the index of the first match',
          'Explain why binary search needs sorted data and runs in O(log n)',
        ),
      ],
      concepts: ['searching', 'linear search', 'found flags', 'binary search'],
      steps: [
        {
          heading: 'Check every element',
          body: 'Linear search starts at the first element and compares each one with the target until it matches or the list runs out.',
          code: 'START\nNUMBERS = [12, 45, 7, 33, 28]\nINPUT TARGET\nFOR i = 0 TO 4\n  IF NUMBERS[i] = TARGET THEN\n    PRINT "Found at index ", i\n  ENDIF\nENDFOR\nSTOP',
        },
        {
          heading: 'Remember the answer',
          body: 'A found flag starts false and becomes true when a match appears. After the loop the flag tells you whether to print success or failure.',
          code: 'START\nNUMBERS = [12, 45, 7, 33, 28]\nINPUT TARGET\nFOUND = FALSE\nFOR i = 0 TO 4\n  IF NUMBERS[i] = TARGET THEN\n    FOUND = TRUE\n  ENDIF\nENDFOR\nIF FOUND THEN\n  PRINT "Found it"\nELSE\n  PRINT "Not in the list"\nENDIF\nSTOP',
        },
        {
          heading: 'Stop early when you can',
          body: 'Because the loop variable is available, a match can print its index and stop the search immediately. That saves comparisons when the target is near the front.',
        },
        {
          heading: 'Binary search needs order',
          body: 'Binary search halves the remaining range by checking the middle. It is much faster, but only works on sorted data, which is why sorting and searching are often taught together.',
        },
        {
          heading: pick(level, '', 'Search cost', 'Binary search'),
          body: pick(
            level,
            '',
            'Linear search is O(n): in the worst case every element is checked once.',
            'Binary search is O(log n): 1,000 sorted items need about 10 comparisons, but unsorted data makes the halving invalid.',
          ),
        },
      ],
      quiz: [
        {
          question: 'What does a found flag do?',
          options: ['Sorts the list', 'Records whether a match happened', 'Stores the target', 'Counts the elements'],
          answerIndex: 1,
          explanation: 'The flag starts false and switches to true when the search finds the target.',
        },
        {
          question: 'When can binary search be used?',
          options: ['On any list', 'Only on sorted data', 'Only on numbers', 'Only on lists of length 10'],
          answerIndex: 1,
          explanation: 'Halving the range only works when the data is ordered.',
        },
        {
          question: 'How many elements does a linear search check in the worst case?',
          options: ['1', 'All of them', 'Half of them', 'log n of them'],
          answerIndex: 1,
          explanation: 'If the target is last or missing, every element is compared.',
        },
      ],
      challenge: {
        title: 'Find the position',
        brief:
          'Print the index of the first occurrence of a target in the list, or -1 if it is not there. Only the first match should be reported.',
        starterCode: 'START\nNUMBERS = [12, 45, 7, 33, 28]\nINPUT TARGET\nPOSITION = -1\n// find the target and record its index\nPRINT POSITION\nSTOP',
      },
    }),
  },
  {
    key: 'strings',
    test: /string|text|character|word/i,
    build: (level) => ({
      title: 'Strings: Working with Text',
      summary: pick(
        level,
        'Text is stored in strings. Students create strings, join them with + or commas, and read individual characters by index.',
        'Text is stored in strings. This lesson covers joining, measuring and walking through characters to build or test a word.',
        'Text is stored in strings. This lesson examines indexing, character-by-character processing and why string concatenation in a loop can be costly.',
      ),
      objectives: [
        'Create a string and print it with a label',
        'Join two strings into one value',
        'Read characters by index and measure the length',
        pick(
          level,
          'Print a friendly sentence from two inputs',
          'Count the characters in a word',
          'Explain why repeatedly appending to a string is O(n²) in some languages',
        ),
      ],
      concepts: ['strings', 'concatenation', 'indexing', 'length'],
      steps: [
        {
          heading: 'Text lives in quotes',
          body: 'A string is text between quotes. Without quotes a word is treated as a variable name, which is a common source of errors.',
          code: 'START\nNAME = "Amina"\nPRINT "Hello, ", NAME\nSTOP',
        },
        {
          heading: 'Join values together',
          body: 'PRINT with commas shows several values side by side. The + operator can also join two strings into one longer string.',
          code: 'START\nFIRST = "Lowe"\nLAST = "Tekam"\nFULL = FIRST + " " + LAST\nPRINT FULL\nSTOP',
        },
        {
          heading: 'Count the characters',
          body: 'len(text) returns the number of characters. The valid indices are 0 to len(text) - 1, so the last character sits at len(text) - 1.',
        },
        {
          heading: 'Visit each character',
          body: 'A loop with an index can inspect letters one at a time. That is the mechanism behind counting vowels, reversing a word and checking palindromes.',
          code: 'START\nWORD = ""\nINPUT WORD\nFOR i = 0 TO len(WORD) - 1\n  PRINT WORD[i]\nENDFOR\nSTOP',
        },
        {
          heading: pick(level, '', 'Strings and numbers', 'Building text efficiently'),
          body: pick(
            level,
            '',
            'Strings and numbers are different types. "7" + 1 joins text while 7 + 1 adds numbers.',
            'Building a string one character at a time can copy the whole string on every pass. A list of pieces joined once at the end is usually better.',
          ),
        },
      ].filter((step) => step.heading.length > 0),
      quiz: [
        {
          question: 'What is the first index of a string?',
          options: ['1', '0', 'The length', 'There is no index'],
          answerIndex: 1,
          explanation: 'Like arrays in CodeLab, strings are indexed from 0.',
        },
        {
          question: 'What does "2" + "3" produce?',
          options: ['5', '"23"', '6', 'An error'],
          answerIndex: 1,
          explanation: 'The + joins the two pieces of text instead of adding numbers.',
        },
        {
          question: 'What is len("Lowe")?',
          options: ['3', '4', '5', '0'],
          answerIndex: 1,
          explanation: 'The word has four characters, so the last valid index is 3.',
        },
      ],
      challenge: {
        title: 'Initials',
        brief:
          'Read a first name and a last name, then print the two initials with a dot, such as "A.N.". Use indexing to take the first character of each name.',
        starterCode: 'START\nFIRST = ""\nLAST = ""\nINPUT FIRST\nINPUT LAST\n// build the initials\nPRINT "A.N."\nSTOP',
      },
    }),
  },
];

const GENERIC_TEMPLATE: TopicTemplate = {
  key: 'generic',
  test: /.*/,
  build: (level) => {
    const topic = 'A New Topic';
    return {
      title: `Foundations: ${topic}`,
      summary: pick(
        level,
        'A gentle, structure-first lesson: read the problem, identify inputs and outputs, then build the algorithm one step at a time.',
        'A structure-first lesson that moves from inputs and outputs to a working algorithm, with a trace and a short quiz.',
        'A structure-first lesson that moves from specification to implementation, with edge cases and a stretch challenge.',
      ),
      objectives: [
        'Describe the problem in terms of inputs, processing and outputs',
        'Write an ordered algorithm in pseudocode',
        'Trace the algorithm with a small example',
        pick(
          level,
          'Run the program and compare the output with your prediction',
          'Handle one unusual input without changing the main path',
          'Identify edge cases and explain how the algorithm behaves on them',
        ),
      ],
      concepts: ['algorithms', 'sequence', 'variables', 'input/output'],
      steps: [
        {
          heading: 'Start with the contract',
          body: 'Before writing code, say what goes in and what comes out. Write one sentence: "Given ..., the program prints ...". That sentence is the specification you will test against.',
        },
        {
          heading: 'Build the skeleton',
          body: 'Every program can start with the same frame: START, the inputs, the work, the output, STOP. Filling the frame is much easier than starting from a blank page.',
          code: 'START\nINPUT VALUE\nRESULT = VALUE * 2\nPRINT "Result:", RESULT\nSTOP',
        },
        {
          heading: 'One step at a time',
          body: 'Add one statement, then run or trace it. Small verified steps are faster than writing a large program and hunting for the first mistake.',
        },
        {
          heading: 'Trace with a small example',
          body: 'Choose the smallest interesting input, write each value after each line, and compare with the output. The first line where the trace and the program disagree is the bug.',
        },
        {
          heading: pick(level, '', 'Edge cases', 'Complexity'),
          body: pick(
            level,
            '',
            'Try a zero, a negative number and a very large number. Each one is a potential edge case.',
            'State the time and space complexity in one sentence and justify it from the loops and storage you used.',
          ),
        },
      ].filter((step) => step.heading.length > 0),
      quiz: [
        {
          question: 'What comes first when solving a programming problem?',
          options: ['Choosing a language', 'Writing code immediately', 'Deciding the inputs and outputs', 'Naming the variables'],
          answerIndex: 2,
          explanation: 'A clear input/output contract makes the algorithm and the tests much easier to write.',
        },
        {
          question: 'What does a trace table record?',
          options: ['Only the final output', 'The value of each variable after each line', 'The program errors', 'The time the program takes'],
          answerIndex: 1,
          explanation: 'A trace shows how state changes line by line, which exposes the first wrong value.',
        },
        {
          question: 'What is pseudocode for?',
          options: ['Running on a computer directly', 'Planning an algorithm in readable steps', 'Replacing all comments', 'Measuring speed'],
          answerIndex: 1,
          explanation: 'Pseudocode is a language-neutral plan that is easier to change than real code.',
        },
      ],
      challenge: {
        title: 'Plan, build, trace',
        brief:
          'Choose a small calculation, write its input/output contract, implement it in pseudocode, then trace it with two different inputs. Print both results.',
        starterCode: 'START\nINPUT VALUE\nRESULT = VALUE + 1\nPRINT "Result:", RESULT\nSTOP',
      },
    };
  },
};

/** Pull a readable topic label out of the free-text topic. */
function topicLabel(topic: string): string {
  const cleaned = topic.trim().replace(/\s+/g, ' ').replace(/["'`]/g, '');
  if (!cleaned) return 'Programming Foundations';
  return titleCase(cleaned).slice(0, 80);
}

function genericOutline(topic: string, level: LessonLevel): LessonOutline {
  const outline = GENERIC_TEMPLATE.build(level);
  const label = topicLabel(topic);
  return {
    ...outline,
    title: `Foundations: ${label}`,
    summary: `A ${level} lesson on ${label.toLowerCase()}. ${outline.summary}`,
    objectives: [
      `Explain what ${label.toLowerCase()} is and why it is useful`,
      ...outline.objectives.slice(1),
    ],
    challenge: {
      ...outline.challenge,
      title: `Practise ${label}`,
      brief: `Apply ${label.toLowerCase()} to a small problem: decide the inputs and outputs, write the pseudocode, then trace it with two examples. ${outline.challenge.brief}`,
    },
  };
}

export function generateLessonOutline(
  topic: string,
  level: 'beginner' | 'intermediate' | 'advanced',
): {
  title: string;
  summary: string;
  objectives: string[];
  concepts: string[];
  steps: Array<{ heading: string; body: string; code?: string }>;
  quiz: Array<{ question: string; options: string[]; answerIndex: number; explanation: string }>;
  challenge: { title: string; brief: string; starterCode: string };
} {
  const normalized = (topic ?? '').trim();
  const safeLevel: LessonLevel = level === 'intermediate' || level === 'advanced' ? level : 'beginner';
  if (!normalized) {
    const generic = genericOutline('programming foundations', safeLevel);
    return {
      ...generic,
      title: 'Foundations: Programming Basics',
      summary: `A ${safeLevel} lesson covering programming basics (${LEVEL_PHRASE[safeLevel]}). ${generic.summary}`,
    };
  }
  const template = TOPIC_TEMPLATES.find((candidate) => candidate.test.test(normalized));
  if (!template) return genericOutline(normalized, safeLevel);
  const outline = template.build(safeLevel);
  return outline;
}
