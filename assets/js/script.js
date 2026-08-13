document.addEventListener('DOMContentLoaded', () => {
    'use strict';

    const NS =
        'http://www.w3.org/2000/svg';

    const W = 1050;
    const H = 680;

    const PLAYER_DIAMETER = 27;
    const PLAYER_RADIUS =
        PLAYER_DIAMETER / 2;

    const LINK_GAP =
        PLAYER_RADIUS + 4;

    let currentTool = 'move';

    let history = [];
    let historyStep = -1;

    let zoomLevel = 1;

    let panX = 0;
    let panY = 0;

    let isPanning = false;

    let panStart = null;
    let panPointerId = null;

    let drawing = false;
    let drawStart = null;
    let drawPreview = null;

    let linkStartPlayer = null;
    let pathStartPlayer = null;

    let selectedMarker = null;

    let activeRosterTab = 'home';

    let pitchColor = '#1a5c38';
    let homeColor = '#e74c3c';
    let awayColor = '#3498db';
    let gkColor = '#e67e22';

    let boardData =
        createInitialBoard();

    const $ = id =>
        document.getElementById(id);

    const pitchContainer =
        $('pitch-container');

    const boardWrapper =
        $('board-wrapper');

    const pitchSvg =
        $('pitch-svg');

    const elementsSvg =
        $('elements-svg');

    const htmlLayers =
        $('html-elements-layer');

    const footerTool =
        $('footer-tool');

    const footerHint =
        $('footer-hint');

    const selectionPanel =
        $('selection-panel');

    /* =========================
       INITIAL BOARD
       ========================= */

    function createInitialBoard() {
        return {
            homeTeam: {
                formation: '',
                players: []
            },

            awayTeam: {
                formation: '',
                players: []
            },

            ball: {
                id: 'ball',
                x: 525,
                y: 340
            },

            cones: [],

            notes: [],

            arrows: [],

            links: [],

            passingPaths: [],

            colors: {
                pitch: pitchColor,
                home: homeColor,
                away: awayColor,
                gk: gkColor
            }
        };
    }

    /* =========================
       UTILITIES
       ========================= */

    function clamp(
        value,
        min,
        max
    ) {
        return Math.max(
            min,
            Math.min(max, value)
        );
    }

    function distance(a, b) {
        return Math.hypot(
            a.x - b.x,
            a.y - b.y
        );
    }

    function makeId(prefix) {
        return (
            `${prefix}-${Date.now()}-${Math.random()
                .toString(36)
                .slice(2, 8)}`
        );
    }

    function makeSvgElement(
        tag,
        attrs = {}
    ) {
        const el =
            document.createElementNS(
                NS,
                tag
            );

        Object.entries(attrs)
            .forEach(
                ([key, value]) => {
                    el.setAttribute(
                        key,
                        value
                    );
                }
            );

        return el;
    }

    function arrowHead(
        x1,
        y1,
        x2,
        y2,
        color,
        size = 12
    ) {
        const angle =
            Math.atan2(
                y2 - y1,
                x2 - x1
            );

        const a1 =
            angle +
            Math.PI * 0.82;

        const a2 =
            angle -
            Math.PI * 0.82;

        const p1 =
            `${x2},${y2}`;

        const p2 =
            `${x2 + Math.cos(a1) * size},${
                y2 + Math.sin(a1) * size
            }`;

        const p3 =
            `${x2 + Math.cos(a2) * size},${
                y2 + Math.sin(a2) * size
            }`;

        return makeSvgElement(
            'polygon',
            {
                points:
                    `${p1} ${p2} ${p3}`,

                fill: color
            }
        );
    }

    /* =========================
       PITCH CENTERING
       ========================= */

    function fitBoardWrapper() {
        if (
            !pitchContainer ||
            !boardWrapper
        ) {
            return;
        }

        const cw =
            pitchContainer.clientWidth;

        const ch =
            pitchContainer.clientHeight;

        if (!cw || !ch) {
            return;
        }

        const availableWidth =
            Math.min(
                cw * 0.9,
                1100
            );

        const availableHeight =
            Math.min(
                ch * 0.85,
                700
            );

        const aspect =
            W / H;

        let width =
            availableWidth;

        let height =
            width / aspect;

        if (
            height >
            availableHeight
        ) {
            height =
                availableHeight;

            width =
                height * aspect;
        }

        boardWrapper.style.width =
            `${Math.round(width)}px`;

        boardWrapper.style.height =
            `${Math.round(height)}px`;

        /*
         * Saat zoom kembali 1,
         * lapangan harus kembali
         * tepat di tengah.
         */
        if (
            zoomLevel === 1 &&
            !isPanning
        ) {
            panX = 0;
            panY = 0;

            boardWrapper.style.transform =
                'translate3d(0, 0, 0) scale(1)';
        }
    }

    let fitResizeTimer = null;

    window.addEventListener(
        'resize',
        () => {
            clearTimeout(
                fitResizeTimer
            );

            fitResizeTimer =
                setTimeout(() => {
                    fitBoardWrapper();

                    if (
                        zoomLevel === 1
                    ) {
                        panX = 0;
                        panY = 0;
                    }

                    updateTransform();

                    renderBoard();
                }, 80);
        }
    );

    /* =========================
       COORDINATE
       ========================= */

    function getPointFromEvent(e) {
        const rect =
            boardWrapper.getBoundingClientRect();

        const scale =
            zoomLevel || 1;

        const rawWidth =
            rect.width / scale;

        const rawHeight =
            rect.height / scale;

        const x =
            (
                e.clientX -
                rect.left
            ) / scale;

        const y =
            (
                e.clientY -
                rect.top
            ) / scale;

        return {
            x: clamp(
                x *
                    W /
                    rawWidth,
                0,
                W
            ),

            y: clamp(
                y *
                    H /
                    rawHeight,
                0,
                H
            )
        };
    }

    /* =========================
       FORMATIONS
       ========================= */

    const formationsCoordinates = {
        '4-4-2': [
            [100, 340, 'GK'],
            [250, 150, 'DF'],
            [220, 270, 'DF'],
            [220, 410, 'DF'],
            [250, 530, 'DF'],
            [370, 140, 'MF'],
            [350, 270, 'MF'],
            [350, 410, 'MF'],
            [370, 540, 'MF'],
            [450, 280, 'FW'],
            [450, 400, 'FW']
        ],

        '4-3-3': [
            [100, 340, 'GK'],
            [250, 150, 'DF'],
            [220, 270, 'DF'],
            [220, 410, 'DF'],
            [250, 530, 'DF'],
            [360, 240, 'MF'],
            [330, 340, 'MF'],
            [360, 440, 'MF'],
            [440, 180, 'FW'],
            [450, 340, 'FW'],
            [440, 500, 'FW']
        ],

        '3-5-2': [
            [100, 340, 'GK'],
            [220, 200, 'DF'],
            [200, 340, 'DF'],
            [220, 480, 'DF'],
            [360, 120, 'MF'],
            [340, 230, 'MF'],
            [330, 340, 'MF'],
            [340, 450, 'MF'],
            [360, 560, 'MF'],
            [450, 280, 'FW'],
            [450, 400, 'FW']
        ],

        '4-5-1': [
            [100, 340, 'GK'],
            [250, 150, 'DF'],
            [220, 270, 'DF'],
            [220, 410, 'DF'],
            [250, 530, 'DF'],
            [360, 120, 'MF'],
            [340, 230, 'MF'],
            [330, 340, 'MF'],
            [340, 450, 'MF'],
            [360, 560, 'MF'],
            [450, 340, 'FW']
        ],

        '3-4-3': [
            [100, 340, 'GK'],
            [220, 200, 'DF'],
            [200, 340, 'DF'],
            [220, 480, 'DF'],
            [360, 150, 'MF'],
            [340, 270, 'MF'],
            [340, 410, 'MF'],
            [360, 530, 'MF'],
            [440, 180, 'FW'],
            [450, 340, 'FW'],
            [440, 500, 'FW']
        ],

        '5-3-2': [
            [100, 340, 'GK'],
            [240, 120, 'DF'],
            [220, 230, 'DF'],
            [200, 340, 'DF'],
            [220, 450, 'DF'],
            [240, 560, 'DF'],
            [360, 240, 'MF'],
            [340, 340, 'MF'],
            [360, 440, 'MF'],
            [450, 280, 'FW'],
            [450, 400, 'FW']
        ]
    };

    function applyFormation(
        team,
        formationName
    ) {
        const coords =
            formationsCoordinates[
                formationName
            ];

        if (!coords) {
            return;
        }

        const players =
            coords.map(
                (c, idx) => ({
                    id:
                        `${team}-${idx + 1}`,

                    number:
                        idx + 1,

                    name:
                        idx === 0
                            ? 'Goalkeeper'
                            : `Player ${
                                  idx + 1
                              }`,

                    x:
                        team === 'home'
                            ? c[0]
                            : W - c[0],

                    y: c[1],

                    isGK:
                        idx === 0,

                    team
                })
            );

        boardData[
            `${team}Team`
        ] = {
            formation:
                formationName,

            players
        };

        boardData.links =
            boardData.links.filter(
                link =>
                    findPlayer(
                        link.p1
                    ) &&
                    findPlayer(
                        link.p2
                    )
            );

        boardData.passingPaths =
            boardData.passingPaths.filter(
                path =>
                    findPlayer(
                        path.from
                    ) &&
                    findPlayer(
                        path.to
                    )
            );

        linkStartPlayer = null;
        pathStartPlayer = null;

        saveHistory();

        renderBoard();

        updateRosterUI();
    }

    function syncFormationSelects() {
        $('home-formation-select')
            .value =
            boardData.homeTeam
                .formation || '';

        $('away-formation-select')
            .value =
            boardData.awayTeam
                .formation || '';
    }

    function findPlayer(id) {
        return [
            ...boardData.homeTeam.players,
            ...boardData.awayTeam.players
        ].find(
            player =>
                player.id === id
        );
    }

    /* =========================
       HISTORY
       ========================= */

    function saveHistory() {
        const snapshot =
            JSON.stringify(
                boardData
            );

        if (
            historyStep >= 0 &&
            history[
                historyStep
            ] === snapshot
        ) {
            return;
        }

        history =
            history.slice(
                0,
                historyStep + 1
            );

        history.push(snapshot);

        if (
            history.length > 60
        ) {
            history.shift();
        }

        historyStep =
            history.length - 1;

        updateHistoryButtons();
    }

    function restoreHistory(index) {
        if (
            index < 0 ||
            index >= history.length
        ) {
            return;
        }

        boardData =
            JSON.parse(
                history[index]
            );

        historyStep =
            index;

        selectedMarker =
            null;

        hideSelection();

        linkStartPlayer =
            null;

        pathStartPlayer =
            null;

        applyColorsFromBoardData();

        renderBoard();

        updateRosterUI();

        syncFormationSelects();

        updateHistoryButtons();
    }

    function undo() {
        if (
            historyStep > 0
        ) {
            restoreHistory(
                historyStep - 1
            );
        }
    }

    function redo() {
        if (
            historyStep <
            history.length - 1
        ) {
            restoreHistory(
                historyStep + 1
            );
        }
    }

    function updateHistoryButtons() {
        const undo =
            $('undo-btn');

        const redo =
            $('redo-btn');

        if (undo) {
            undo.style.opacity =
                historyStep > 0
                    ? '1'
                    : '0.35';
        }

        if (redo) {
            redo.style.opacity =
                historyStep <
                history.length - 1
                    ? '1'
                    : '0.35';
        }
    }

    /* =========================
       COLORS
       ========================= */

    function applyColorsFromBoardData() {
        const colors =
            boardData.colors || {};

        pitchColor =
            colors.pitch ||
            pitchColor;

        homeColor =
            colors.home ||
            homeColor;

        awayColor =
            colors.away ||
            awayColor;

        gkColor =
            colors.gk ||
            gkColor;

        const rect =
            pitchSvg.querySelector(
                'rect'
            );

        if (rect) {
            rect.setAttribute(
                'fill',
                pitchColor
            );
        }

        document.documentElement.style.setProperty(
            '--pitch-bg',
            pitchColor
        );

        const picker =
            $('pitch-custom-color');

        if (picker) {
            picker.value =
                pitchColor;
        }
    }

    function setPitchColor(color) {
        pitchColor =
            color;

        boardData.colors.pitch =
            color;

        const rect =
            pitchSvg.querySelector(
                'rect'
            );

        if (rect) {
            rect.setAttribute(
                'fill',
                color
            );
        }

        document.documentElement.style.setProperty(
            '--pitch-bg',
            color
        );
    }

    /* =========================
       RENDER BOARD
       ========================= */

    function renderBoard() {
        elementsSvg.innerHTML =
            '';

        htmlLayers.innerHTML =
            '';

        renderPassingPaths();

        renderLinks();

        boardData.arrows.forEach(
            renderArrow
        );

        renderCones();

        renderNotes();

        renderBall();

        renderPlayers();

        updateStats();

        updateSelectionVisual();
    }

    /* =========================
       PASSING PATH
       ========================= */

    function renderPassingPaths() {
        boardData.passingPaths.forEach(
            path => {
                const start =
                    findPlayer(
                        path.from
                    );

                const target =
                    findPlayer(
                        path.to
                    );

                if (
                    !start ||
                    !target
                ) {
                    return;
                }

                const dx =
                    target.x -
                    start.x;

                const dy =
                    target.y -
                    start.y;

                const len =
                    Math.max(
                        1,
                        Math.hypot(
                            dx,
                            dy
                        )
                    );

                const ux =
                    dx / len;

                const uy =
                    dy / len;

                const x1 =
                    start.x +
                    ux * LINK_GAP;

                const y1 =
                    start.y +
                    uy * LINK_GAP;

                const x2 =
                    target.x -
                    ux * LINK_GAP;

                const y2 =
                    target.y -
                    uy * LINK_GAP;

                const line =
                    makeSvgElement(
                        'line',
                        {
                            x1,
                            y1,
                            x2,
                            y2,

                            stroke:
                                '#2ecc71',

                            'stroke-width':
                                5,

                            'stroke-dasharray':
                                '12 8',

                            'stroke-linecap':
                                'round',

                            opacity:
                                0.9
                        }
                    );

                line.classList.add(
                    'path-highlight'
                );

                line.style.pointerEvents =
                    'none';

                elementsSvg.appendChild(
                    line
                );

                const head =
                    arrowHead(
                        x1,
                        y1,
                        x2,
                        y2,
                        '#2ecc71',
                        14
                    );

                head.classList.add(
                    'path-highlight'
                );

                head.style.pointerEvents =
                    'none';

                elementsSvg.appendChild(
                    head
                );

                const startCircle =
                    makeSvgElement(
                        'circle',
                        {
                            cx:
                                start.x,

                            cy:
                                start.y,

                            r:
                                PLAYER_RADIUS +
                                6,

                            fill:
                                'none',

                            stroke:
                                '#2ecc71',

                            'stroke-width':
                                3
                        }
                    );

                startCircle.classList.add(
                    'path-highlight'
                );

                startCircle.style.pointerEvents =
                    'none';

                elementsSvg.appendChild(
                    startCircle
                );

                const targetCircle =
                    makeSvgElement(
                        'circle',
                        {
                            cx:
                                target.x,

                            cy:
                                target.y,

                            r:
                                PLAYER_RADIUS +
                                6,

                            fill:
                                'none',

                            stroke:
                                '#2ecc71',

                            'stroke-width':
                                3
                        }
                    );

                targetCircle.classList.add(
                    'path-highlight'
                );

                targetCircle.style.pointerEvents =
                    'none';

                elementsSvg.appendChild(
                    targetCircle
                );
            }
        );
    }

    function handlePassingPath(
        player
    ) {
        if (!pathStartPlayer) {
            pathStartPlayer =
                player;

            footerHint.textContent =
                `Path start: #${player.number}. Select target player.`;

            return;
        }

        if (
            pathStartPlayer.id ===
            player.id
        ) {
            pathStartPlayer =
                null;

            footerHint.textContent =
                'Select a start and target player.';

            return;
        }

        const start =
            pathStartPlayer;

        const target =
            player;

        boardData.passingPaths.push(
            {
                id:
                    makeId(
                        'passing'
                    ),

                from:
                    start.id,

                to:
                    target.id
            }
        );

        saveHistory();

        footerHint.textContent =
            `Passing path: #${start.number} → #${target.number}`;

        pathStartPlayer =
            null;

        renderBoard();
    }

    /* =========================
       LINKS
       ========================= */

    function renderLinks() {
        boardData.links.forEach(
            link => {
                const p1 =
                    findPlayer(
                        link.p1
                    );

                const p2 =
                    findPlayer(
                        link.p2
                    );

                if (
                    !p1 ||
                    !p2
                ) {
                    return;
                }

                const dx =
                    p2.x -
                    p1.x;

                const dy =
                    p2.y -
                    p1.y;

                const len =
                    Math.hypot(
                        dx,
                        dy
                    );

                if (len < 1) {
                    return;
                }

                const ux =
                    dx / len;

                const uy =
                    dy / len;

                const x1 =
                    p1.x +
                    ux * LINK_GAP;

                const y1 =
                    p1.y +
                    uy * LINK_GAP;

                const x2 =
                    p2.x -
                    ux * LINK_GAP;

                const y2 =
                    p2.y -
                    uy * LINK_GAP;

                const group =
                    makeSvgElement(
                        'g',
                        {
                            'data-object-id':
                                link.id
                        }
                    );

                const line =
                    makeSvgElement(
                        'line',
                        {
                            x1,
                            y1,
                            x2,
                            y2,

                            stroke:
                                '#f1c40f',

                            'stroke-width':
                                4,

                            'stroke-dasharray':
                                '10 8',

                            'stroke-linecap':
                                'round'
                        }
                    );

                line.style.pointerEvents =
                    'none';

                const hit =
                    makeSvgElement(
                        'line',
                        {
                            x1,
                            y1,
                            x2,
                            y2,

                            stroke:
                                'transparent',

                            'stroke-width':
                                16,

                            'stroke-linecap':
                                'round'
                        }
                    );

                hit.style.pointerEvents =
                    currentTool ===
                    'erase'
                        ? 'stroke'
                        : 'none';

                group.appendChild(
                    line
                );

                group.appendChild(
                    hit
                );

                hit.addEventListener(
                    'pointerdown',
                    e => {
                        if (
                            currentTool !==
                            'erase'
                        ) {
                            return;
                        }

                        e.stopPropagation();

                        boardData.links =
                            boardData.links.filter(
                                item =>
                                    item.id !==
                                    link.id
                            );

                        saveHistory();

                        renderBoard();
                    }
                );

                elementsSvg.appendChild(
                    group
                );
            }
        );
    }

    function handlePlayerLink(
        player
    ) {
        if (!linkStartPlayer) {
            linkStartPlayer =
                player;

            footerHint.textContent =
                `Start selected: #${player.number}. Select a teammate.`;

            return;
        }

        if (
            linkStartPlayer.id ===
            player.id
        ) {
            linkStartPlayer =
                null;

            footerHint.textContent =
                'Select two teammates to link.';

            return;
        }

        if (
            linkStartPlayer.team !==
            player.team
        ) {
            footerHint.textContent =
                'Link Teammates only connects players on the same team.';

            return;
        }

        const exists =
            boardData.links.some(
                link =>
                    (
                        link.p1 ===
                            linkStartPlayer.id &&
                        link.p2 ===
                            player.id
                    ) ||
                    (
                        link.p1 ===
                            player.id &&
                        link.p2 ===
                            linkStartPlayer.id
                    )
            );

        if (!exists) {
            boardData.links.push(
                {
                    id:
                        makeId(
                            'link'
                        ),

                    p1:
                        linkStartPlayer.id,

                    p2:
                        player.id
                }
            );

            saveHistory();
        }

        linkStartPlayer =
            null;

        footerHint.textContent =
            'Link created. Select another pair.';

        renderBoard();
    }

    /* =========================
       MARKERS
       ========================= */

    function createMarkerElement(
        x,
        y,
        type
    ) {
        const div =
            document.createElement(
                'div'
            );

        div.className =
            `board-marker ${type}-marker`;

        div.style.position =
            'absolute';

        div.style.left =
            `${(x / W) * 100}%`;

        div.style.top =
            `${(y / H) * 100}%`;

        div.style.transform =
            'translate(-50%, -50%)';

        div.style.pointerEvents =
            'auto';

        div.style.cursor =
            currentTool === 'move'
                ? 'grab'
                : 'pointer';

        div.dataset.type =
            type;

        return div;
    }

    function attachMarkerEvents(
        el,
        marker,
        type
    ) {
        el.dataset.markerId =
            marker.id || '';

        el.addEventListener(
            'pointerdown',
            e => {
                e.stopPropagation();

                if (
                    currentTool ===
                    'erase'
                ) {
                    if (
                        type ===
                        'player'
                    ) {
                        footerHint.textContent =
                            'Players and goalkeepers cannot be erased.';

                        return;
                    }

                    if (
                        type ===
                        'ball'
                    ) {
                        footerHint.textContent =
                            'The kickoff ball cannot be erased.';

                        return;
                    }

                    removeMarkerObject(
                        marker,
                        type
                    );

                    selectedMarker =
                        null;

                    hideSelection();

                    saveHistory();

                    renderBoard();

                    return;
                }

                if (
                    currentTool ===
                        'link-teammates' &&
                    type ===
                        'player'
                ) {
                    handlePlayerLink(
                        marker
                    );

                    return;
                }

                if (
                    currentTool ===
                        'passing-path' &&
                    type ===
                        'player'
                ) {
                    handlePassingPath(
                        marker
                    );

                    return;
                }

                if (
                    currentTool ===
                    'move'
                ) {
                    startMarkerDrag(
                        e,
                        marker,
                        type,
                        el
                    );
                }

                else {
                    selectMarker(
                        marker,
                        type
                    );
                }
            }
        );

        el.addEventListener(
            'click',
            e => {
                e.stopPropagation();

                if (
                    currentTool ===
                    'move'
                ) {
                    selectMarker(
                        marker,
                        type
                    );
                }
            }
        );
    }

    /* =========================
       PLAYER RENDER
       ========================= */

    function renderPlayers() {
        [
            ...boardData.homeTeam.players,
            ...boardData.awayTeam.players
        ].forEach(player => {
            const div =
                createMarkerElement(
                    player.x,
                    player.y,
                    'player'
                );

            div.title =
                player.name ||
                `Player ${player.number}`;

            div.dataset.playerId =
                player.id;

            div.style.width =
                `${(
                    PLAYER_DIAMETER /
                    W
                ) * 100}%`;

            div.style.height =
                `${(
                    PLAYER_DIAMETER /
                    H
                ) * 100}%`;

            div.style.borderRadius =
                player.isGK
                    ? '5px'
                    : '50%';

            div.style.background =
                player.isGK
                    ? gkColor
                    : player.team ===
                        'home'
                        ? homeColor
                        : awayColor;

            div.style.color =
                '#fff';

            div.style.border =
                '2px solid #fff';

            div.style.fontSize =
                '10px';

            div.style.fontWeight =
                '700';

            div.style.display =
                'flex';

            div.style.alignItems =
                'center';

            div.style.justifyContent =
                'center';

            div.style.textShadow =
                '0 1px 2px #000';

            div.style.zIndex =
                '5';

            const number =
                document.createElement(
                    'span'
                );

            number.textContent =
                player.number;

            number.style.pointerEvents =
                'none';

            div.appendChild(
                number
            );

            const name =
                document.createElement(
                    'span'
                );

            name.className =
                'player-name-label';

            name.textContent =
                player.name ||
                `Player ${player.number}`;

            name.style.position =
                'absolute';

            name.style.left =
                '50%';

            name.style.top =
                '100%';

            name.style.transform =
                'translate(-50%, 4px)';

            name.style.padding =
                '1px 4px';

            name.style.background =
                'rgba(0,0,0,.82)';

            name.style.color =
                '#fff';

            name.style.borderRadius =
                '3px';

            name.style.fontSize =
                '9px';

            name.style.fontWeight =
                '600';

            name.style.lineHeight =
                '11px';

            name.style.whiteSpace =
                'nowrap';

            name.style.maxWidth =
                '120px';

            name.style.overflow =
                'hidden';

            name.style.textOverflow =
                'ellipsis';

            name.style.pointerEvents =
                'none';

            name.style.textShadow =
                'none';

            div.appendChild(
                name
            );

            attachMarkerEvents(
                div,
                player,
                'player'
            );

            htmlLayers.appendChild(
                div
            );
        });
    }

    function renderBall() {
        const ball =
            createMarkerElement(
                boardData.ball.x,
                boardData.ball.y,
                'ball'
            );

        ball.style.width =
            '18px';

        ball.style.height =
            '18px';

        ball.style.borderRadius =
            '50%';

        ball.style.background =
            '#fff';

        ball.style.border =
            '2px solid #111';

        ball.style.boxShadow =
            '0 1px 4px rgba(0,0,0,.5)';

        attachMarkerEvents(
            ball,
            boardData.ball,
            'ball'
        );

        htmlLayers.appendChild(
            ball
        );
    }

    function renderCones() {
        boardData.cones.forEach(
            cone => {
                const div =
                    createMarkerElement(
                        cone.x,
                        cone.y,
                        'cone'
                    );

                div.className +=
                    ' cone-marker';

                const img =
                    document.createElement(
                        'img'
                    );

                img.src =
                    'assets/icons/cone.svg';

                img.alt =
                    'Cone';

                img.height =
                    24;

                div.appendChild(
                    img
                );

                attachMarkerEvents(
                    div,
                    cone,
                    'cone'
                );

                htmlLayers.appendChild(
                    div
                );
            }
        );
    }

    function renderNotes() {
        boardData.notes.forEach(
            note => {
                const div =
                    createMarkerElement(
                        note.x,
                        note.y,
                        'note'
                    );

                div.textContent =
                    note.text ||
                    'Note';

                div.style.background =
                    'rgba(30,30,30,.9)';

                div.style.color =
                    '#fff';

                div.style.border =
                    '1px solid #aaa';

                div.style.borderRadius =
                    '4px';

                div.style.padding =
                    '4px 7px';

                div.style.fontSize =
                    '12px';

                div.style.whiteSpace =
                    'nowrap';

                attachMarkerEvents(
                    div,
                    note,
                    'note'
                );

                htmlLayers.appendChild(
                    div
                );
            }
        );
    }

    /* =========================
       DRAG
       ========================= */

    function startMarkerDrag(
        e,
        marker,
        type,
        el
    ) {
        if (
            type ===
            'arrow'
        ) {
            return;
        }

        el.setPointerCapture?.(
            e.pointerId
        );

        const start =
            getPointFromEvent(e);

        const original = {
            x: marker.x,
            y: marker.y
        };

        let moved = false;

        const move = ev => {
            const point =
                getPointFromEvent(
                    ev
                );

            marker.x =
                point.x;

            marker.y =
                point.y;

            moved =
                moved ||
                distance(
                    start,
                    point
                ) > 2;

            el.style.left =
                `${(
                    point.x /
                    W
                ) * 100}%`;

            el.style.top =
                `${(
                    point.y /
                    H
                ) * 100}%`;

            if (
                type ===
                'player'
            ) {
                updateLinkedLinesLive(
                    marker
                );

                updatePassingPathsLive(
                    marker
                );
            }
        };

        const up = () => {
            el.removeEventListener(
                'pointermove',
                move
            );

            el.removeEventListener(
                'pointerup',
                up
            );

            el.removeEventListener(
                'pointercancel',
                up
            );

            if (moved) {
                saveHistory();

                renderBoard();

                updateRosterUI();
            }

            else {
                marker.x =
                    original.x;

                marker.y =
                    original.y;

                selectMarker(
                    marker,
                    type
                );
            }
        };

        el.addEventListener(
            'pointermove',
            move
        );

        el.addEventListener(
            'pointerup',
            up
        );

        el.addEventListener(
            'pointercancel',
            up
        );
    }

    function updateLinkedLinesLive(
        player
    ) {
        boardData.links.forEach(
            link => {
                if (
                    link.p1 !==
                        player.id &&
                    link.p2 !==
                        player.id
                ) {
                    return;
                }

                const p1 =
                    findPlayer(
                        link.p1
                    );

                const p2 =
                    findPlayer(
                        link.p2
                    );

                if (!p1 || !p2) {
                    return;
                }

                const dx =
                    p2.x -
                    p1.x;

                const dy =
                    p2.y -
                    p1.y;

                const len =
                    Math.hypot(
                        dx,
                        dy
                    ) || 1;

                const ux =
                    dx / len;

                const uy =
                    dy / len;

                const x1 =
                    p1.x +
                    ux *
                        LINK_GAP;

                const y1 =
                    p1.y +
                    uy *
                        LINK_GAP;

                const x2 =
                    p2.x -
                    ux *
                        LINK_GAP;

                const y2 =
                    p2.y -
                    uy *
                        LINK_GAP;

                const group =
                    elementsSvg.querySelector(
                        `g[data-object-id="${CSS.escape(
                            link.id
                        )}"]`
                    );

                if (!group) {
                    return;
                }

                group
                    .querySelectorAll(
                        'line'
                    )
                    .forEach(
                        line => {
                            line.setAttribute(
                                'x1',
                                x1
                            );

                            line.setAttribute(
                                'y1',
                                y1
                            );

                            line.setAttribute(
                                'x2',
                                x2
                            );

                            line.setAttribute(
                                'y2',
                                y2
                            );
                        }
                    );
            }
        );
    }

    function updatePassingPathsLive(
        player
    ) {
        boardData.passingPaths.forEach(
            path => {
                if (
                    path.from !==
                        player.id &&
                    path.to !==
                        player.id
                ) {
                    return;
                }

                /*
                 * Passing path memakai
                 * koordinat data sehingga
                 * render ulang diperlukan
                 * agar posisi garis tetap
                 * mengikuti pemain.
                 */
                renderBoard();
            }
        );
    }

    /* =========================
       REMOVE
       ========================= */

    function removeMarkerObject(
        obj,
        type
    ) {
        if (
            type ===
            'cone'
        ) {
            boardData.cones =
                boardData.cones.filter(
                    x =>
                        x.id !==
                        obj.id
                );
        }

        if (
            type ===
            'note'
        ) {
            boardData.notes =
                boardData.notes.filter(
                    x =>
                        x.id !==
                        obj.id
                );
        }

        if (
            type ===
            'arrow'
        ) {
            boardData.arrows =
                boardData.arrows.filter(
                    x =>
                        x.id !==
                        obj.id
                );
        }
    }

    /* =========================
       ARROWS
       ========================= */

    function renderArrow(arr) {
        const color =
            arr.color ||
            '#f39c12';

        const group =
            makeSvgElement(
                'g',
                {
                    'data-object-id':
                        arr.id
                }
            );

        if (
            arr.type ===
            'run-arrow'
        ) {
            const dx =
                arr.x2 -
                arr.x1;

            const dy =
                arr.y2 -
                arr.y1;

            const len =
                Math.max(
                    1,
                    Math.hypot(
                        dx,
                        dy
                    )
                );

            const nx =
                -dy /
                len;

            const ny =
                dx /
                len;

            const curve =
                Math.min(
                    90,
                    len *
                        0.28
                );

            const cx =
                (
                    arr.x1 +
                    arr.x2
                ) /
                    2 +
                nx * curve;

            const cy =
                (
                    arr.y1 +
                    arr.y2
                ) /
                    2 +
                ny * curve;

            group.appendChild(
                makeSvgElement(
                    'path',
                    {
                        d:
                            `M ${arr.x1} ${arr.y1} ` +
                            `Q ${cx} ${cy} ${arr.x2} ${arr.y2}`,

                        stroke:
                            '#f1c40f',

                        'stroke-width':
                            5,

                        fill:
                            'none',

                        'stroke-linecap':
                            'round'
                    }
                )
            );

            group.appendChild(
                arrowHead(
                    arr.x1,
                    arr.y1,
                    arr.x2,
                    arr.y2,
                    '#f1c40f',
                    14
                )
            );
        }

        else if (
            arr.type ===
            'press-arrow'
        ) {
            const line =
                makeSvgElement(
                    'line',
                    {
                        x1:
                            arr.x1,

                        y1:
                            arr.y1,

                        x2:
                            arr.x2,

                        y2:
                            arr.y2,

                        stroke:
                            '#e74c3c',

                        'stroke-width':
                            4,

                        'stroke-dasharray':
                            '9,6',

                        'stroke-linecap':
                            'round'
                    }
                );

            group.appendChild(
                line
            );

            group.appendChild(
                arrowHead(
                    arr.x1,
                    arr.y1,
                    arr.x2,
                    arr.y2,
                    '#e74c3c',
                    13
                )
            );
        }

        else {
            const colorMap = {
                'straight-arrow':
                    '#f39c12',

                'pass-arrow':
                    '#3498db',

                line:
                    '#ffffff'
            };

            const stroke =
                colorMap[
                    arr.type
                ] || color;

            const line =
                makeSvgElement(
                    'line',
                    {
                        x1:
                            arr.x1,

                        y1:
                            arr.y1,

                        x2:
                            arr.x2,

                        y2:
                            arr.y2,

                        stroke,

                        'stroke-width':
                            arr.type ===
                            'line'
                                ? 3
                                : 4,

                        'stroke-linecap':
                            'round'
                    }
                );

            if (
                arr.type ===
                'pass-arrow'
            ) {
                line.setAttribute(
                    'stroke-dasharray',
                    '8,7'
                );
            }

            group.appendChild(
                line
            );

            if (
                arr.type !==
                'line'
            ) {
                group.appendChild(
                    arrowHead(
                        arr.x1,
                        arr.y1,
                        arr.x2,
                        arr.y2,
                        stroke,
                        13
                    )
                );
            }
        }

        group.style.pointerEvents =
            'stroke';

        group.addEventListener(
            'click',
            e => {
                e.stopPropagation();

                if (
                    currentTool ===
                    'erase'
                ) {
                    boardData.arrows =
                        boardData.arrows.filter(
                            arrow =>
                                arrow.id !==
                                arr.id
                        );

                    saveHistory();

                    renderBoard();

                    return;
                }

                if (
                    currentTool ===
                    'move'
                ) {
                    selectMarker(
                        arr,
                        'arrow'
                    );
                }
            }
        );

        elementsSvg.appendChild(
            group
        );
    }

    /* =========================
       DRAWING
       ========================= */

    function startDrawing(e) {
        if (
            ![
                'straight-arrow',
                'run-arrow',
                'pass-arrow',
                'press-arrow',
                'line'
            ].includes(
                currentTool
            )
        ) {
            return;
        }

        if (
            e.target.closest(
                '.board-marker'
            )
        ) {
            return;
        }

        drawing = true;

        drawStart =
            getPointFromEvent(e);

        elementsSvg.setPointerCapture?.(
            e.pointerId
        );
    }

    function updateDrawing(e) {
        if (!drawing) {
            return;
        }

        const end =
            getPointFromEvent(e);

        if (
            drawPreview
        ) {
            drawPreview.remove();
        }

        drawPreview =
            renderPreview({
                x1:
                    drawStart.x,

                y1:
                    drawStart.y,

                x2:
                    end.x,

                y2:
                    end.y,

                type:
                    currentTool
            });

        elementsSvg.appendChild(
            drawPreview
        );
    }

    function finishDrawing(e) {
        if (!drawing) {
            return;
        }

        const end =
            getPointFromEvent(e);

        drawing = false;

        if (
            drawPreview
        ) {
            drawPreview.remove();

            drawPreview = null;
        }

        makeArrow(
            drawStart,
            end,
            currentTool
        );

        drawStart = null;
    }

    function renderPreview(
        arr
    ) {
        const group =
            makeSvgElement(
                'g'
            );

        const color =
            arr.type ===
            'line'
                ? '#fff'
                : arr.type ===
                    'pass-arrow'
                    ? '#3498db'
                    : arr.type ===
                        'press-arrow'
                        ? '#e74c3c'
                        : '#f39c12';

        group.appendChild(
            makeSvgElement(
                'line',
                {
                    x1:
                        arr.x1,

                    y1:
                        arr.y1,

                    x2:
                        arr.x2,

                    y2:
                        arr.y2,

                    stroke:
                        color,

                    'stroke-width':
                        4,

                    'stroke-dasharray':
                        '8,6',

                    'stroke-linecap':
                        'round'
                }
            )
        );

        group.style.pointerEvents =
            'none';

        return group;
    }

    function makeArrow(
        point1,
        point2,
        type
    ) {
        if (
            distance(
                point1,
                point2
            ) < 14
        ) {
            footerHint.textContent =
                'Drag farther to draw an arrow.';

            return;
        }

        const colors = {
            'straight-arrow':
                '#f39c12',

            'run-arrow':
                '#f1c40f',

            'pass-arrow':
                '#3498db',

            'press-arrow':
                '#e74c3c',

            line:
                '#ffffff'
        };

        boardData.arrows.push({
            id:
                makeId(
                    'arrow'
                ),

            x1:
                point1.x,

            y1:
                point1.y,

            x2:
                point2.x,

            y2:
                point2.y,

            type,

            color:
                colors[type]
        });

        saveHistory();

        renderBoard();
    }

    /* =========================
       SELECTION
       ========================= */

    function selectMarker(
        marker,
        type
    ) {
        selectedMarker = {
            marker,
            type
        };

        selectionPanel.style.display =
            'block';

        const playerFields =
            $('selection-player-fields');

        const noteFields =
            $('selection-note-fields');

        playerFields.style.display =
            type === 'player'
                ? 'block'
                : 'none';

        noteFields.style.display =
            type === 'note'
                ? 'block'
                : 'none';

        if (
            type ===
            'player'
        ) {
            $('sel-jersey').value =
                marker.number;

            $('sel-name').value =
                marker.name;
        }

        if (
            type ===
            'note'
        ) {
            $('sel-note-text').value =
                marker.text;
        }

        updateSelectionVisual();
    }

    function hideSelection() {
        selectionPanel.style.display =
            'none';
    }

    function updateSelectionVisual() {
        document
            .querySelectorAll(
                '.board-marker.selected'
            )
            .forEach(
                el =>
                    el.classList.remove(
                        'selected'
                    )
            );

        if (
            !selectedMarker
        ) {
            return;
        }

        const marker =
            selectedMarker.marker;

        document
            .querySelectorAll(
                '.board-marker'
            )
            .forEach(
                el => {
                    if (
                        selectedMarker.type ===
                            'player' &&
                        el.dataset.playerId ===
                            marker.id
                    ) {
                        el.classList.add(
                            'selected'
                        );
                    }
                }
            );
    }

    /* =========================
       PLAYER INPUT
       ========================= */

    $('sel-name').addEventListener(
        'input',
        e => {
            if (
                !selectedMarker ||
                selectedMarker.type !==
                    'player'
            ) {
                return;
            }

            const player =
                findPlayer(
                    selectedMarker
                        .marker.id
                );

            if (!player) {
                return;
            }

            player.name =
                e.target.value;

            selectedMarker.marker =
                player;

            const rosterInput =
                document.querySelector(
                    `.roster-item input[data-player-id="${CSS.escape(
                        player.id
                    )}"]`
                );

            if (
                rosterInput &&
                rosterInput !==
                    e.target
            ) {
                rosterInput.value =
                    player.name;
            }

            renderBoard();
        }
    );

    $('sel-name').addEventListener(
        'change',
        () => {
            if (
                selectedMarker?.type ===
                'player'
            ) {
                saveHistory();
            }
        }
    );

    $('sel-name').addEventListener(
        'blur',
        () => {
            if (
                selectedMarker?.type ===
                'player'
            ) {
                saveHistory();
            }
        }
    );

    $('sel-jersey').addEventListener(
        'change',
        e => {
            if (
                !selectedMarker ||
                selectedMarker.type !==
                    'player'
            ) {
                return;
            }

            const number =
                clamp(
                    parseInt(
                        e.target.value,
                        10
                    ) || 1,
                    1,
                    99
                );

            selectedMarker.marker
                .number =
                number;

            saveHistory();

            renderBoard();

            updateRosterUI();
        }
    );

    $('sel-note-text').addEventListener(
        'change',
        e => {
            if (
                !selectedMarker ||
                selectedMarker.type !==
                    'note'
            ) {
                return;
            }

            selectedMarker.marker
                .text =
                e.target.value.trim() ||
                'Note';

            saveHistory();

            renderBoard();
        }
    );

    $('sel-remove-btn').addEventListener(
        'click',
        () => {
            if (!selectedMarker) {
                return;
            }

            if (
                selectedMarker.type ===
                    'player' ||
                selectedMarker.type ===
                    'ball'
            ) {
                footerHint.textContent =
                    selectedMarker.type ===
                    'player'
                        ? 'Players and goalkeepers cannot be removed.'
                        : 'The kickoff ball cannot be removed.';

                return;
            }

            removeMarkerObject(
                selectedMarker.marker,
                selectedMarker.type
            );

            selectedMarker = null;

            hideSelection();

            saveHistory();

            renderBoard();
        }
    );

    /* =========================
       ROSTER
       ========================= */

    function updateRosterUI() {
        const container =
            $('roster-list-container');

        container.innerHTML = '';

        const players =
            activeRosterTab ===
            'home'
                ? boardData
                      .homeTeam
                      .players
                : boardData
                      .awayTeam
                      .players;

        if (!players.length) {
            container.innerHTML =
                `
                <p
                    style="
                        font-size:12px;
                        color:var(--text-secondary);
                        text-align:center;
                        padding:10px;
                    "
                >
                    No players yet.
                    Pick a formation above.
                </p>
                `;

            return;
        }

        players.forEach(
            player => {
                const item =
                    document.createElement(
                        'div'
                    );

                item.className =
                    'roster-item';

                const number =
                    document.createElement(
                        'span'
                    );

                number.textContent =
                    player.number;

                const input =
                    document.createElement(
                        'input'
                    );

                input.type =
                    'text';

                input.value =
                    player.name;

                input.dataset.playerId =
                    player.id;

                input.addEventListener(
                    'input',
                    () => {
                        player.name =
                            input.value;

                        if (
                            selectedMarker?.marker ===
                            player
                        ) {
                            $('sel-name')
                                .value =
                                player.name;
                        }

                        renderBoard();
                    }
                );

                input.addEventListener(
                    'change',
                    () => {
                        saveHistory();

                        renderBoard();
                    }
                );

                input.addEventListener(
                    'blur',
                    () =>
                        saveHistory()
                );

                item.append(
                    number,
                    input
                );

                container.appendChild(
                    item
                );
            }
        );
    }

    function updateStats() {
        $('stat-home-players')
            .textContent =
            boardData
                .homeTeam
                .players.length;

        $('stat-away-players')
            .textContent =
            boardData
                .awayTeam
                .players.length;

        $('stat-cones')
            .textContent =
            boardData
                .cones.length;

        $('stat-arrows')
            .textContent =
            boardData
                .arrows.length +
            boardData
                .links.length +
            boardData
                .passingPaths.length;
    }

    /* =========================
       FOOTER
       ========================= */

    function updateFooter() {
        footerTool.textContent =
            currentTool;

        const hints = {
            none:
                'pick a tool to begin',

            move:
                'click and drag any marker',

            erase:
                'click a cone, note, or arrow to delete',

            cone:
                'click the pitch to place a cone',

            text:
                'click the pitch to add a note',

            'straight-arrow':
                'click and drag on pitch to draw',

            'run-arrow':
                'click and drag on pitch to draw',

            'pass-arrow':
                'click and drag on pitch to draw',

            'press-arrow':
                'click and drag on pitch to draw',

            line:
                'click and drag on pitch to draw',

            'link-teammates':
                'click two teammates to link',

            'passing-path':
                'click start and target player'
        };

        footerHint.textContent =
            hints[
                currentTool
            ] || '';
    }

    /* =========================
       TOOLS
       ========================= */

    document
        .querySelectorAll(
            '.tool-item'
        )
        .forEach(item => {
            item.addEventListener(
                'click',
                () => {
                    const tool =
                        item.dataset.tool;

                    if (
                        currentTool ===
                        tool
                    ) {
                        currentTool =
                            'none';

                        item.classList.remove(
                            'active'
                        );
                    }

                    else {
                        document
                            .querySelectorAll(
                                '.tool-item'
                            )
                            .forEach(
                                el =>
                                    el.classList.remove(
                                        'active'
                                    )
                            );

                        currentTool =
                            tool;

                        item.classList.add(
                            'active'
                        );
                    }

                    linkStartPlayer =
                        null;

                    pathStartPlayer =
                        null;

                    updateFooter();

                    renderBoard();
                }
            );
        });

    $('home-formation-select')
        .addEventListener(
            'change',
            e => {
                if (
                    e.target.value
                ) {
                    applyFormation(
                        'home',
                        e.target.value
                    );
                }
            }
        );

    $('away-formation-select')
        .addEventListener(
            'change',
            e => {
                if (
                    e.target.value
                ) {
                    applyFormation(
                        'away',
                        e.target.value
                    );
                }
            }
        );

    $('roster-home-tab')
        .addEventListener(
            'click',
            () => {
                activeRosterTab =
                    'home';

                $('roster-home-tab')
                    .classList.add(
                        'active'
                    );

                $('roster-away-tab')
                    .classList.remove(
                        'active'
                    );

                updateRosterUI();
            }
        );

    $('roster-away-tab')
        .addEventListener(
            'click',
            () => {
                activeRosterTab =
                    'away';

                $('roster-away-tab')
                    .classList.add(
                        'active'
                    );

                $('roster-home-tab')
                    .classList.remove(
                        'active'
                    );

                updateRosterUI();
            }
        );

    /* =========================
       PITCH COLOR
       ========================= */

    document
        .querySelectorAll(
            '#pitch-color-options .color-circle'
        )
        .forEach(circle => {
            circle.addEventListener(
                'click',
                () => {
                    setPitchColor(
                        circle.dataset
                            .color
                    );

                    saveHistory();
                }
            );
        });

    $('pitch-custom-color')
        .addEventListener(
            'input',
            e => {
                setPitchColor(
                    e.target.value
                );
            }
        );

    $('pitch-custom-color')
        .addEventListener(
            'change',
            () =>
                saveHistory()
        );

    document
        .querySelectorAll(
            '#home-color-options .color-circle'
        )
        .forEach(circle => {
            circle.addEventListener(
                'click',
                () => {
                    homeColor =
                        circle.dataset
                            .color;

                    boardData.colors.home =
                        homeColor;

                    renderBoard();

                    saveHistory();
                }
            );
        });

    document
        .querySelectorAll(
            '#away-color-options .color-circle'
        )
        .forEach(circle => {
            circle.addEventListener(
                'click',
                () => {
                    awayColor =
                        circle.dataset
                            .color;

                    boardData.colors.away =
                        awayColor;

                    renderBoard();

                    saveHistory();
                }
            );
        });

    document
        .querySelectorAll(
            '#gk-color-options .color-circle'
        )
        .forEach(circle => {
            circle.addEventListener(
                'click',
                () => {
                    gkColor =
                        circle.dataset
                            .color;

                    boardData.colors.gk =
                        gkColor;

                    renderBoard();

                    saveHistory();
                }
            );
        });

    /* =========================
       ZOOM
       ========================= */

    function setZoom(value) {
        zoomLevel =
            clamp(
                value,
                0.5,
                2
            );

        updateTransform();
    }

    function updateTransform() {
        boardWrapper.style.transform =
            `translate3d(${panX}px, ${panY}px, 0) scale(${zoomLevel})`;
    }

    $('zoom-in-btn')
        .addEventListener(
            'click',
            () =>
                setZoom(
                    zoomLevel +
                        0.1
                )
        );

    $('zoom-out-btn')
        .addEventListener(
            'click',
            () =>
                setZoom(
                    zoomLevel -
                        0.1
                )
        );

    $('zoom-in-overlay')
        .addEventListener(
            'click',
            () =>
                setZoom(
                    zoomLevel +
                        0.1
                )
        );

    $('zoom-out-overlay')
        .addEventListener(
            'click',
            () =>
                setZoom(
                    zoomLevel -
                        0.1
                )
        );

    $('zoom-reset-overlay')
        .addEventListener(
            'click',
            () => {
                zoomLevel = 1;

                panX = 0;
                panY = 0;

                updateTransform();

                fitBoardWrapper();
            }
        );

    pitchContainer.addEventListener(
        'wheel',
        e => {
            if (!e.ctrlKey) {
                return;
            }

            e.preventDefault();

            setZoom(
                zoomLevel +
                    (
                        e.deltaY < 0
                            ? 0.1
                            : -0.1
                    )
            );
        },
        {
            passive: false
        }
    );

    /* =========================
       PITCH POINTER
       ========================= */

    pitchContainer.addEventListener(
        'pointerdown',
        e => {
            if (
                e.button !== 0
            ) {
                return;
            }

            if (
                e.target.closest(
                    '.pitch-zoom-controls'
                ) ||
                e.target.closest(
                    '.home-formation'
                ) ||
                e.target.closest(
                    '.away-formation'
                )
            ) {
                return;
            }

            if (
                currentTool ===
                    'none' ||
                currentTool ===
                    'move' ||
                currentTool ===
                    'erase' ||
                currentTool ===
                    'link-teammates' ||
                currentTool ===
                    'passing-path'
            ) {
                return;
            }

            if (
                currentTool ===
                    'cone' ||
                currentTool ===
                    'text'
            ) {
                const point =
                    getPointFromEvent(
                        e
                    );

                if (
                    currentTool ===
                    'cone'
                ) {
                    boardData.cones.push(
                        {
                            id:
                                makeId(
                                    'cone'
                                ),

                            x:
                                point.x,

                            y:
                                point.y
                        }
                    );
                }

                else {
                    const text =
                        prompt(
                            'Masukkan teks catatan:'
                        );

                    if (
                        text !==
                            null &&
                        text.trim()
                    ) {
                        boardData.notes.push(
                            {
                                id:
                                    makeId(
                                        'note'
                                    ),

                                x:
                                    point.x,

                                y:
                                    point.y,

                                text:
                                    text.trim()
                            }
                        );
                    }
                }

                saveHistory();

                renderBoard();

                return;
            }

            startDrawing(e);
        }
    );

    elementsSvg.addEventListener(
        'pointermove',
        updateDrawing
    );

    elementsSvg.addEventListener(
        'pointerup',
        finishDrawing
    );

    elementsSvg.addEventListener(
        'pointercancel',
        finishDrawing
    );

    /* =========================
       KEYBOARD
       ========================= */

    document.addEventListener(
        'keydown',
        e => {
            if (
                e.code ===
                    'Space' &&
                !e.repeat
            ) {
                e.preventDefault();

                pitchContainer.classList.add(
                    'panning'
                );
            }

            if (
                (
                    e.ctrlKey ||
                    e.metaKey
                ) &&
                e.key.toLowerCase() ===
                    'z'
            ) {
                e.preventDefault();

                if (
                    e.shiftKey
                ) {
                    redo();
                }

                else {
                    undo();
                }
            }

            if (
                (
                    e.ctrlKey ||
                    e.metaKey
                ) &&
                e.key.toLowerCase() ===
                    'y'
            ) {
                e.preventDefault();

                redo();
            }

            if (
                (
                    e.key ===
                        'Delete' ||
                    e.key ===
                        'Backspace'
                ) &&
                selectedMarker
            ) {
                const active =
                    document.activeElement;

                if (
                    active &&
                    [
                        'INPUT',
                        'TEXTAREA',
                        'SELECT'
                    ].includes(
                        active.tagName
                    )
                ) {
                    return;
                }

                if (
                    selectedMarker.type ===
                        'player' ||
                    selectedMarker.type ===
                        'ball'
                ) {
                    footerHint.textContent =
                        selectedMarker.type ===
                        'player'
                            ? 'Players and goalkeepers cannot be removed.'
                            : 'The kickoff ball cannot be removed.';

                    return;
                }

                removeMarkerObject(
                    selectedMarker.marker,
                    selectedMarker.type
                );

                selectedMarker =
                    null;

                hideSelection();

                saveHistory();

                renderBoard();
            }
        }
    );

    document.addEventListener(
        'keyup',
        e => {
            if (
                e.code ===
                'Space'
            ) {
                pitchContainer.classList.remove(
                    'panning'
                );
            }
        }
    );

    /* =========================
       PAN
       ========================= */

    boardWrapper.addEventListener(
        'pointerdown',
        e => {
            if (
                e.button !==
                0
            ) {
                return;
            }

            if (
                e.target.closest(
                    '.board-marker'
                )
            ) {
                return;
            }

            if (
                !pitchContainer.classList.contains(
                    'panning'
                )
            ) {
                return;
            }

            isPanning = true;

            panPointerId =
                e.pointerId;

            panStart = {
                clientX:
                    e.clientX,

                clientY:
                    e.clientY,

                panX,
                panY
            };

            boardWrapper.setPointerCapture?.(
                e.pointerId
            );
        }
    );

    boardWrapper.addEventListener(
        'pointermove',
        e => {
            if (
                !isPanning ||
                e.pointerId !==
                    panPointerId
            ) {
                return;
            }

            panX =
                panStart.panX +
                e.clientX -
                panStart.clientX;

            panY =
                panStart.panY +
                e.clientY -
                panStart.clientY;

            updateTransform();
        }
    );

    function endPan(e) {
        if (
            e.pointerId !==
            panPointerId
        ) {
            return;
        }

        isPanning = false;

        panPointerId =
            null;
    }

    boardWrapper.addEventListener(
        'pointerup',
        endPan
    );

    boardWrapper.addEventListener(
        'pointercancel',
        endPan
    );

    /* =========================
       BUTTONS
       ========================= */

    $('undo-btn')
        .addEventListener(
            'click',
            undo
        );

    $('redo-btn')
        .addEventListener(
            'click',
            redo
        );

    $('clear-all-btn')
        .addEventListener(
            'click',
            () => {
                if (
                    !confirm(
                        'Clear the whole board?'
                    )
                ) {
                    return;
                }

                boardData =
                    createInitialBoard();

                selectedMarker =
                    null;

                hideSelection();

                linkStartPlayer =
                    null;

                pathStartPlayer =
                    null;

                $('home-formation-select')
                    .value = '';

                $('away-formation-select')
                    .value = '';

                zoomLevel = 1;

                panX = 0;
                panY = 0;

                updateTransform();

                saveHistory();

                renderBoard();

                updateRosterUI();
            }
        );

    /* =========================
       THEME
       ========================= */

    function applyTheme(
        theme,
        persist = true
    ) {
        const isLight =
            theme ===
            'light';

        document.body.classList.toggle(
            'light-theme',
            isLight
        );

        document.body.classList.toggle(
            'dark-theme',
            !isLight
        );

        const button =
            $('theme-toggle-btn');

        const label =
            $('theme-mode-label');

        if (button) {
            button.dataset.theme =
                isLight
                    ? 'light'
                    : 'dark';

            button.title =
                isLight
                    ? 'Switch to Dark Mode'
                    : 'Switch to Light Mode';

            button.setAttribute(
                'aria-label',
                button.title
            );

            button.setAttribute(
                'aria-pressed',
                String(isLight)
            );
        }

        if (label) {
            label.textContent =
                isLight
                    ? 'LIGHT'
                    : 'DARK';
        }

        if (persist) {
            try {
                localStorage.setItem(
                    'matchboard-theme',
                    isLight
                        ? 'light'
                        : 'dark'
                );
            }

            catch (e) {}
        }
    }

    function loadTheme() {
        let saved = 'dark';

        try {
            saved =
                localStorage.getItem(
                    'matchboard-theme'
                ) || 'dark';
        }

        catch (e) {}

        applyTheme(
            saved ===
                'light'
                ? 'light'
                : 'dark',
            false
        );
    }

    $('theme-toggle-btn')
        .addEventListener(
            'click',
            () => {
                const next =
                    document.body.classList.contains(
                        'light-theme'
                    )
                        ? 'dark'
                        : 'light';

                applyTheme(
                    next
                );
            }
        );

    /* =========================
       INITIALIZE
       ========================= */

    loadTheme();

    fitBoardWrapper();

    setPitchColor(
        pitchColor
    );

    updateFooter();

    saveHistory();

    renderBoard();

    updateRosterUI();

    updateStats();

    updateTransform();

    /*
     * Jalankan sekali lagi setelah
     * layout browser selesai.
     */
    requestAnimationFrame(
        () => {
            fitBoardWrapper();

            updateTransform();
        }
    );
});