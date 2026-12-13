/**
 * Lowe CodeLab — sample programs.
 *
 * Every sample has the same observable behaviour: it reads two numbers from
 * standard input (4 and 7 in the editor demo) and prints their sum as
 * `Sum: 11`. They are intentionally free of tricks so they can be used for
 * round-trip conversion tests.
 */

import type { Language } from './ast';

const PSEUDOCODE = `// Lowe CodeLab sample — add two numbers
START
DECLARE a AS INTEGER
DECLARE b AS INTEGER
DECLARE sum AS INTEGER
INPUT a
INPUT b
SET sum = a + b
PRINT "Sum:", sum
STOP
`;

const PYTHON = `# Lowe CodeLab sample — add two numbers
a = int(input())
b = int(input())
total = a + b
print("Sum:", total)
`;

const C = `/* Lowe CodeLab sample — add two numbers */
#include <stdio.h>

int main(void) {
    double a = 0.0;
    double b = 0.0;
    double sum = 0.0;

    scanf("%lf", &a);
    scanf("%lf", &b);

    sum = a + b;
    printf("Sum: %g\\n", sum);
    return 0;
}
`;

const CPP = `// Lowe CodeLab sample — add two numbers
#include <iostream>

int main() {
    double a = 0.0;
    double b = 0.0;
    double sum = 0.0;

    std::cin >> a >> b;

    sum = a + b;
    std::cout << "Sum: " << sum << std::endl;
    return 0;
}
`;

export const SAMPLE_PROGRAMS: Record<Language, string> = {
  pseudocode: PSEUDOCODE,
  python: PYTHON,
  c: C,
  cpp: CPP,
};
