# Voronoi Full Test: Grading Criteria

If the program is not implemented with divide and conquer, it gets 0 points.

## Program (50 points)

For items 1-3, the TA will click arbitrary points by hand.

### 1. Divide (10 points total)

- 1.1 The program clearly performs a divide step (5 pts)
- 1.2 It uses color or some other way to show which points are currently being processed (5 pts)

### 2. Convex hull (15 points total)

- 2.1 The canvas can show: (a) the convex hulls of the left and right sides before merging; (b) the convex hull after merging

### 3. Merge (15 points total)

Must run step by step.

- 3.1 Pause before each merge, and show the left and right Voronoi diagrams in different colors (5 pts)
- 3.2 Draw the hyperplane in another color (5 pts)
- 3.3 Erase the extra line segments (5 pts)

### 4. Test data (10 points total)

If the program cannot read the test data one case at a time, this item gets 0 points.

There are 20 test cases in total, including the ones given on the course webpage, and every case has at least 4 points. Each case drawn correctly earns 0.5 points. A case that is drawn incorrectly gets nothing; there is no partial credit.

The test cases break down as:

- 4-6 points: 12 cases
- 7-12 points: 6 cases
- 13-24 points: 2 cases

## Time complexity analysis (10 points)

### 5. Hyperplane time complexity (5 points total)

- 5.1 Finding the hyperplane takes O(n) time (5 pts)
- 5.2 Not O(n) (3 pts)
- 5.3 Hyperplane not implemented (0 pts)

### 6. Convex hull time complexity (5 points total)

- 6.1 The convex hull takes O(n) time (5 pts)
- 6.2 Not O(n) (3 pts)
- 6.3 Convex hull not implemented (0 pts)

## Bonus points

- All correct on 50-100 point cases: +1
- All correct on 101-500 point cases: +1
- All correct on cases with more than 500 points: +1
