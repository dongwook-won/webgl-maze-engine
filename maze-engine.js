"use strict";
let canvas, gl, program;

let positions = []; // Line geometry for maze walls
let vertexMap;     // Adjacency map (cell key -> traversable neighbors)
let ratCell;       // Current agent position [row, col]
let direction;     // Agent facing: 1=Up, 2=Down, 3=Left, 4=Right

let numRows = 5;
let numCols = 5;

window.onload = function init() {
    setupWebGL();
    setupUI();
    generateMaze();

    loadDataToGPU(positions);
    render();
};

// =============================
//  WebGL Setup & Configuration
// =============================
function setupWebGL() {
    canvas = document.getElementById("gl-canvas");
    gl = canvas.getContext("webgl2");
    if (!gl) {
        alert("WebGL 2.0 isn't available");
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(1.0, 1.0, 1.0, 1.0);

    program = initShaders(gl, "vertex-shader", "fragment-shader");
    gl.useProgram(program);
}

function setupUI() {
    document.getElementById("generate").onclick = () => {
        positions = [];
        generateMaze();
        loadDataToGPU(positions);
        render();
    };

    document.getElementById("row-slider").onchange = (event) => {
        numRows = parseInt(event.target.value);
        document.getElementById("row-value").textContent = numRows;
    };

    document.getElementById("col-slider").onchange = (event) => {
        numCols = parseInt(event.target.value);
        document.getElementById("col-value").textContent = numCols;
    };

    window.onkeydown = handleKeyPress;
}

function loadDataToGPU(dataArray) {
    let bufferId = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bufferId);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(dataArray), gl.STATIC_DRAW);

    let positionLoc = gl.getAttribLocation(program, "aPosition");
    gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(positionLoc);
}

function render() {
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.LINES, 0, positions.length);
    drawRat();
}

// =============================
//  Maze Generation (DFS Backtracking)
// =============================
function generateMaze() {
    document.getElementById("win").style.display = "none";

    positions = [];
    ratCell = [0, 0];
    direction = 1;

    vertexMap = {};

    const grid = Array.from({ length: numRows }, () =>
        Array.from({ length: numCols }, () => ({
            t: true, r: true, b: true, l: true, visited: false
        }))
    );

    const stack = [[0, 0]];
    grid[0][0].visited = true;

    const getUnvisitedNeighbors = (r, c) => {
        const n = [];
        if (c < numCols - 1 && !grid[r][c + 1].visited) n.push([r, c + 1]);
        if (c > 0 && !grid[r][c - 1].visited) n.push([r, c - 1]);
        if (r > 0 && !grid[r - 1][c].visited) n.push([r - 1, c]);
        if (r < numRows - 1 && !grid[r + 1][c].visited) n.push([r + 1, c]);
        return n;
    };
    const removeWall = (r1, c1, r2, c2) => {
        if (c2 > c1) { grid[r1][c1].t = false; grid[r2][c2].b = false; }
        else if (c2 < c1) { grid[r1][c1].b = false; grid[r2][c2].t = false; }
        else if (r2 < r1) { grid[r1][c1].l = false; grid[r2][c2].r = false; }
        else if (r2 > r1) { grid[r1][c1].r = false; grid[r2][c2].l = false; }
    };

    while (stack.length > 0) {
        let [r, c] = stack[stack.length - 1];
        let n = getUnvisitedNeighbors(r, c);
        if (n.length === 0) {
            stack.pop();
        } else {
            let [nextR, nextC] = n[Math.floor(Math.random() * n.length)];
            removeWall(r, c, nextR, nextC);
            grid[nextR][nextC].visited = true;
            stack.push([nextR, nextC]);
        }
    }

    const startCell = [0, Math.floor(Math.random() * numCols)];
    const endCellRow = Math.floor(Math.random() * numCols);

    ratCell = startCell.slice();
    direction = 4;

    grid[startCell[0]][startCell[1]].l = false;  // Entrance
    grid[numRows - 1][endCellRow].r = false;     // Exit

    const key = (r, c) => `${r},${c}`;
    for (let r = 0; r < numRows; r++) {
        for (let c = 0; c < numCols; c++) {
            const adj = [];
            if (!grid[r][c].t) adj.push([r, c + 1]);
            if (!grid[r][c].b) adj.push([r, c - 1]);
            if (!grid[r][c].l) adj.push([r - 1, c]);
            if (!grid[r][c].r) adj.push([r + 1, c]);
            vertexMap[key(r, c)] = adj;
        }
    }

    const vtx = (r, c) => vec2((r / numRows) * 2 - 1, (c / numCols) * 2 - 1);
    const addWall = (r1, c1, r2, c2) => {
        positions.push(vtx(r1, c1));
        positions.push(vtx(r2, c2));
    };

    for (let r = 0; r < numRows; r++) {
        for (let c = 0; c < numCols; c++) {
            if (grid[r][c].t) addWall(r, c + 1, r + 1, c + 1);
            if (grid[r][c].b) addWall(r, c, r + 1, c);
            if (grid[r][c].l) addWall(r, c, r, c + 1);
            if (grid[r][c].r) addWall(r + 1, c, r + 1, c + 1);
        }
    }
}

// =============================
//  Input Handling & Game Logic
// =============================
function handleKeyPress(event) {
    let key = event.key;
    let [r, c] = ratCell;

    if (key === "ArrowLeft") {
        direction = (direction === 1) ? 3 : (direction === 3) ? 2 : (direction === 2) ? 4 : 1;
    } else if (key === "ArrowRight") {
        direction = (direction === 1) ? 4 : (direction === 4) ? 2 : (direction === 2) ? 3 : 1;
    }

    if (key === "ArrowUp") {
        let nextR = r, nextC = c;
        if (direction === 1) nextC++;
        else if (direction === 2) nextC--;
        else if (direction === 3) nextR--;
        else if (direction === 4) nextR++;

        const currentCellKey = `${r},${c}`;
        const canMove = (vertexMap[currentCellKey] || []).some(([nr, nc]) => nr === nextR && nc === nextC);

        if (canMove) {
            ratCell = [nextR, nextC];
        }
    }

    if (ratCell[0] === numRows) {
        document.getElementById("win").style.display = "block";
    }
    loadDataToGPU(positions);
    render();
}

function drawRat() {
    let [rx, ry] = ratCell;
    let ratVertices = createRatVertices(rx, ry, direction);

    loadDataToGPU(ratVertices);
    gl.drawArrays(gl.TRIANGLES, 0, ratVertices.length);
}

/**
 * Generates triangle vertices for agent sprite in NDC space.
 * @param {number} r - Row index in grid
 * @param {number} c - Column index in grid
 * @param {number} dir - Facing: 1=Up, 2=Down, 3=Left, 4=Right
 */
function createRatVertices(r, c, dir) {
    let base = [
        vec2(((r + 0.3) / numRows) * 2 - 1, ((c + 0.1) / numCols) * 2 - 1),
        vec2(((r + 0.7) / numRows) * 2 - 1, ((c + 0.1) / numCols) * 2 - 1),
        vec2(((r + 0.5) / numRows) * 2 - 1, ((c + 0.9) / numCols) * 2 - 1),
    ];

    switch (dir) {
        case 1:
            return base;
        case 2:
            return [
                vec2(((r + 0.3) / numRows) * 2 - 1, ((c + 0.9) / numCols) * 2 - 1),
                vec2(((r + 0.7) / numRows) * 2 - 1, ((c + 0.9) / numCols) * 2 - 1),
                vec2(((r + 0.5) / numRows) * 2 - 1, ((c + 0.1) / numCols) * 2 - 1),
            ];
        case 3:
            return [
                vec2(((r + 0.1) / numRows) * 2 - 1, ((c + 0.5) / numCols) * 2 - 1),
                vec2(((r + 0.9) / numRows) * 2 - 1, ((c + 0.3) / numCols) * 2 - 1),
                vec2(((r + 0.9) / numRows) * 2 - 1, ((c + 0.7) / numCols) * 2 - 1),
            ];
        case 4:
            return [
                vec2(((r + 0.9) / numRows) * 2 - 1, ((c + 0.5) / numCols) * 2 - 1),
                vec2(((r + 0.1) / numRows) * 2 - 1, ((c + 0.3) / numCols) * 2 - 1),
                vec2(((r + 0.1) / numRows) * 2 - 1, ((c + 0.7) / numCols) * 2 - 1),
            ];
        default:
            return base;
    }
}
