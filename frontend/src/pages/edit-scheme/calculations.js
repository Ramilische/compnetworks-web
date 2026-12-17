// Чистые расчёты по топологии сети: маршруты (а в дальнейшем — потоки,
// задержки, стоимость). Не зависят от React и состояния страницы.
import { MAX_ROUTE_NODES, nodeDistance } from './constants.js';

// ---------- Настройки модели ----------

// Каналы сейчас неориентированные: from и to — просто два конца канала.
// Если требования изменятся и каналы станут ориентированными (from → to),
// достаточно включить этот флаг — граф начнёт учитывать только направление
// from → to, а маршруты автоматически будут строиться для каждого
// направления отдельно (упорядоченные пары).
export const DIRECTED_CHANNELS = false;

// true — по маршруту на каждую упорядоченную пару (i, j), i ≠ j;
// false — одна запись на неупорядоченную пару (i < j).
// При DIRECTED_CHANNELS = true упорядоченные пары включаются принудительно.
export const ORDERED_ROUTES = false;

/**
 * @typedef {Object} ChannelGraph
 * @property {Array<Array<{ to: number, channelIndex: number, length: number }>>} adjacency
 *   — список смежности: для каждого узла рёбра { to, channelIndex, length }
 * @property {number[]} ignoredChannels — индексы каналов, пропущенных как некорректные
 */

/**
 * Строит граф каналов схемы.
 * Канал считается корректным, если from/to — целые индексы существующих узлов
 * и from ≠ to. Длина ребра — евклидово расстояние между узлами.
 * Для ориентированного графа добавляется только ребро from → to.
 *
 * @param {{ nodes?: object[], channels?: object[] }} scheme
 * @param {{ directed?: boolean }} [options]
 * @returns {ChannelGraph}
 */
export function buildChannelGraph(scheme, options = {}) {
    const directed = options.directed ?? DIRECTED_CHANNELS;
    const nodes = scheme?.nodes || [];
    const channels = scheme?.channels || [];

    const adjacency = nodes.map(() => []);
    const ignoredChannels = [];

    channels.forEach((channel, channelIndex) => {
        const from = channel?.from;
        const to = channel?.to;
        const isValid =
            Number.isInteger(from) &&
            Number.isInteger(to) &&
            from >= 0 &&
            to >= 0 &&
            from < nodes.length &&
            to < nodes.length &&
            from !== to;

        if (!isValid) {
            ignoredChannels.push(channelIndex);
            return;
        }

        const length = nodeDistance(nodes[from], nodes[to]);
        adjacency[from].push({ to, channelIndex, length });
        if (!directed) {
            adjacency[to].push({ to: from, channelIndex, length });
        }
    });

    return { adjacency, ignoredChannels };
}

/**
 * Дейкстра от узла source по длинам рёбер.
 * Возвращает расстояния и предшественников (узел и канал) для восстановления
 * пути. При равных расстояниях выбор детерминирован: сканирование узлов идёт
 * по возрастанию индекса, а релаксация обновляет родителя только при строго
 * меньшем расстоянии.
 *
 * @param {Array<Array<{ to: number, channelIndex: number, length: number }>>} adjacency
 * @param {number} source
 */
function dijkstra(adjacency, source) {
    const n = adjacency.length;
    const dist = new Array(n).fill(Infinity);
    const prevNode = new Array(n).fill(-1);
    const prevChannel = new Array(n).fill(-1);
    const visited = new Array(n).fill(false);

    dist[source] = 0;

    for (let step = 0; step < n; step++) {
        let current = -1;
        for (let i = 0; i < n; i++) {
            if (visited[i] || dist[i] === Infinity) continue;
            if (current === -1 || dist[i] < dist[current]) {
                current = i;
            }
        }
        if (current === -1) break;
        visited[current] = true;

        for (const edge of adjacency[current]) {
            if (visited[edge.to]) continue;
            const nextDist = dist[current] + edge.length;
            if (nextDist < dist[edge.to]) {
                dist[edge.to] = nextDist;
                prevNode[edge.to] = current;
                prevChannel[edge.to] = edge.channelIndex;
            }
        }
    }

    return { dist, prevNode, prevChannel };
}

/**
 * Восстанавливает маршрут source → target по массивам предшественников.
 * Возвращает индексы узлов (от source до target) и индексы каналов между ними.
 *
 * @param {number} source
 * @param {number} target
 * @param {number[]} prevNode
 * @param {number[]} prevChannel
 */
function reconstructRoute(source, target, prevNode, prevChannel) {
    const nodePath = [];
    const channelPath = [];
    let current = target;

    while (current !== source) {
        nodePath.push(current);
        channelPath.push(prevChannel[current]);
        current = prevNode[current];
    }
    nodePath.push(source);

    nodePath.reverse();
    channelPath.reverse();
    return { nodePath, channelPath };
}

/**
 * Строит кратчайшие маршруты между всеми парами узлов.
 * Вес пути — сумма длин каналов (евклидовых расстояний между узлами);
 * трафик, пропускные способности и цены при выборе пути не учитываются.
 * Недостижимые пары не обрывают расчёт: они возвращаются в unreachable.
 *
 * По умолчанию (DIRECTED_CHANNELS = false, ORDERED_ROUTES = false) считается
 * одна запись на неупорядоченную пару i < j. При ORDERED_ROUTES = true или
 * DIRECTED_CHANNELS = true — по записи на каждое направление.
 *
 * Бросает Error с русским текстом, если узлов меньше двух, узлов больше
 * MAX_ROUTE_NODES или в схеме нет корректных каналов.
 *
 * @param {{ nodes?: object[], channels?: object[] }} scheme
 * @param {{ directed?: boolean, ordered?: boolean }} [options]
 * @returns {{
 *   routes: Array<{
 *     from: number,
 *     to: number,
 *     nodes: number[],
 *     channels: number[],
 *     length: number
 *   }>,
 *   unreachable: Array<{ from: number, to: number }>,
 *   ignoredChannels: number[],
 *   directed: boolean,
 *   ordered: boolean
 * }}
 */
export function computeRoutes(scheme, options = {}) {
    const directed = options.directed ?? DIRECTED_CHANNELS;
    const ordered = options.ordered ?? ORDERED_ROUTES;

    const nodes = scheme?.nodes || [];
    const n = nodes.length;

    if (n < 2) {
        throw new Error('Для построения маршрутов нужно не менее двух узлов');
    }
    if (n > MAX_ROUTE_NODES) {
        throw new Error(
            `Для построения маршрутов допустимо не более ${MAX_ROUTE_NODES} узлов (в схеме ${n})`
        );
    }

    const { adjacency, ignoredChannels } = buildChannelGraph(scheme, { directed });
    const edgeCount = adjacency.reduce((sum, edges) => sum + edges.length, 0);

    if (edgeCount === 0) {
        throw new Error(
            ignoredChannels.length > 0
                ? 'В схеме нет корректных каналов — построить маршруты невозможно'
                : 'В схеме нет каналов — построить маршруты невозможно'
        );
    }

    // Ориентированные каналы имеют смысл только при маршрутах по направлениям
    const pairOrdered = ordered || directed;

    const routes = [];
    const unreachable = [];

    for (let source = 0; source < n; source++) {
        const { dist, prevNode, prevChannel } = dijkstra(adjacency, source);
        // Неупорядоченный режим: каждая пара один раз, от меньшего индекса
        const targetStart = pairOrdered ? 0 : source + 1;

        for (let target = targetStart; target < n; target++) {
            if (target === source) continue;

            if (!Number.isFinite(dist[target])) {
                unreachable.push({ from: source, to: target });
                continue;
            }

            const { nodePath, channelPath } = reconstructRoute(
                source,
                target,
                prevNode,
                prevChannel
            );

            routes.push({
                from: source,
                to: target,
                nodes: nodePath,
                channels: channelPath,
                length: dist[target],
            });
        }
    }

    return {
        routes,
        unreachable,
        ignoredChannels,
        directed,
        ordered: pairOrdered,
    };
}

/**
 * Собирает ручной маршрут из последовательности каналов. Начальный и конечный
 * узлы фиксированы, узлы не должны повторяться, каждый канал — соединять
 * соседние узлы (с учётом направления в ориентированном режиме). Длина
 * считается как сумма евклидовых длин каналов. Результат помечается
 * manual: true.
 *
 * @param {{ nodes?: object[], channels?: object[] }} scheme
 * @param {number} from — начальный узел (индекс в nodes)
 * @param {number} to — конечный узел (индекс в nodes)
 * @param {number[]} channelIndices — индексы каналов в scheme.channels по порядку
 * @param {{ directed?: boolean }} [options]
 * @returns {{ from: number, to: number, nodes: number[],
 *   channels: number[], length: number, manual: true }}
 */
export function buildRouteFromChannels(
    scheme,
    from,
    to,
    channelIndices,
    options = {}
) {
    const nodes = scheme?.nodes || [];
    const channels = scheme?.channels || [];
    const directed = options.directed ?? DIRECTED_CHANNELS;
    const nodeLabel = (index) => nodes[index]?.name || `УК${index + 1}`;

    if (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 0 ||
        to < 0 ||
        from >= nodes.length ||
        to >= nodes.length ||
        from === to
    ) {
        throw new Error('Некорректные начальный и конечный узлы маршрута');
    }
    if (!Array.isArray(channelIndices)) {
        throw new Error('Последовательность каналов маршрута должна быть массивом');
    }

    const pathNodes = [from];
    const pathChannels = [];
    let current = from;
    let length = 0;

    for (const channelIndex of channelIndices) {
        const channel = Number.isInteger(channelIndex)
            ? channels[channelIndex]
            : undefined;
        if (!channel || !isValidChannel(channel, nodes.length)) {
            throw new Error('Канал маршрута не найден или имеет некорректные концы');
        }

        let next;
        if (directed) {
            if (channel.from !== current) {
                throw new Error('Канал маршрута не выходит из текущего узла');
            }
            next = channel.to;
        } else if (channel.from === current) {
            next = channel.to;
        } else if (channel.to === current) {
            next = channel.from;
        } else {
            throw new Error('Канал маршрута не соединён с текущим узлом');
        }

        if (pathNodes.includes(next)) {
            throw new Error(
                `Маршрут не должен повторять узел «${nodeLabel(next)}»`
            );
        }

        pathNodes.push(next);
        pathChannels.push(channelIndex);
        length += nodeDistance(nodes[current], nodes[next]);
        current = next;
    }

    if (current !== to) {
        throw new Error(
            `Маршрут должен заканчиваться в узле «${nodeLabel(to)}»`
        );
    }

    return {
        from,
        to,
        nodes: pathNodes,
        channels: pathChannels,
        length,
        manual: true,
    };
}

/**
 * Возвращает копию routeResult с заменённым маршрутом routeIndex.
 * Начальный и конечный узлы заменяемого маршрута менять нельзя; остальные
 * маршруты и служебные поля результата сохраняются.
 *
 * @param {object} routeResult
 * @param {number} routeIndex
 * @param {object} route — новый маршрут { from, to, nodes, channels, length, manual? }
 * @returns {object}
 */
export function replaceRouteInResult(routeResult, routeIndex, route) {
    if (!routeResult || !Array.isArray(routeResult.routes)) {
        throw new Error('Сначала рассчитайте маршруты');
    }
    if (
        !Number.isInteger(routeIndex) ||
        routeIndex < 0 ||
        routeIndex >= routeResult.routes.length
    ) {
        throw new Error('Маршрут для редактирования не найден');
    }

    const oldRoute = routeResult.routes[routeIndex];
    if (!route || route.from !== oldRoute.from || route.to !== oldRoute.to) {
        throw new Error('Начальный и конечный узлы маршрута менять нельзя');
    }

    const routes = routeResult.routes.slice();
    routes[routeIndex] = route;
    return { ...routeResult, routes };
}

/**
 * Проверяет сохранённый результат computeRoutes на согласованность со схемой:
 * структуру, ссылки на существующие узлы и каналы, связность каждого маршрута
 * и соответствие длины. Нужна при загрузке схемы с сервера: если данные
 * повреждены или разошлись с топологией, результат игнорируется и его можно
 * пересчитать кнопкой «Рассчитать маршруты».
 *
 * @param {*} result — значение поля routeResult схемы
 * @param {{ nodes?: object[], channels?: object[] }} scheme
 * @returns {boolean}
 */
export function isValidRouteResult(result, scheme) {
    if (!result || typeof result !== 'object') return false;
    if (typeof result.directed !== 'boolean' || typeof result.ordered !== 'boolean') {
        return false;
    }
    // Ориентированные каналы всегда дают упорядоченные маршруты
    if (result.directed && !result.ordered) return false;
    if (
        !Array.isArray(result.routes) ||
        !Array.isArray(result.unreachable) ||
        !Array.isArray(result.ignoredChannels)
    ) {
        return false;
    }

    const nodes = scheme?.nodes || [];
    const channels = scheme?.channels || [];
    const n = nodes.length;

    const isValidPair = (from, to) =>
        Number.isInteger(from) &&
        Number.isInteger(to) &&
        from >= 0 &&
        to >= 0 &&
        from < n &&
        to < n &&
        from !== to;

    // Каждая пара узлов должна быть ровно один раз: либо с маршрутом,
    // либо в unreachable (пары маршрутов добавляются в этот же Set ниже).
    const pairKeys = new Set();

    for (const pair of result.unreachable) {
        if (!pair || !isValidPair(pair.from, pair.to)) return false;
        if (!result.ordered && pair.from >= pair.to) return false;
        const key = `${pair.from}:${pair.to}`;
        if (pairKeys.has(key)) return false;
        pairKeys.add(key);
    }

    for (const channelIndex of result.ignoredChannels) {
        if (
            !Number.isInteger(channelIndex) ||
            channelIndex < 0 ||
            channelIndex >= channels.length
        ) {
            return false;
        }
    }

    for (const route of result.routes) {
        if (!route || typeof route !== 'object') return false;
        if (!isValidPair(route.from, route.to)) return false;
        if (!result.ordered && route.from >= route.to) return false;
        if (route.manual !== undefined && typeof route.manual !== 'boolean') {
            return false;
        }
        if (!Array.isArray(route.nodes) || !Array.isArray(route.channels)) return false;
        if (route.nodes.length < 2) return false;
        if (route.channels.length !== route.nodes.length - 1) return false;
        if (route.nodes[0] !== route.from || route.nodes[route.nodes.length - 1] !== route.to) {
            return false;
        }
        if (!Number.isFinite(route.length) || route.length < 0) return false;

        // Узлы маршрута существуют и не повторяются
        const seen = new Set();
        for (const nodeIndex of route.nodes) {
            if (!Number.isInteger(nodeIndex) || nodeIndex < 0 || nodeIndex >= n) return false;
            if (seen.has(nodeIndex)) return false;
            seen.add(nodeIndex);
        }

        // Каждый канал существует, соединяет соседние узлы маршрута,
        // а сумма длин каналов совпадает с сохранённой длиной маршрута.
        let expectedLength = 0;
        for (let i = 0; i < route.channels.length; i++) {
            const channelIndex = route.channels[i];
            if (
                !Number.isInteger(channelIndex) ||
                channelIndex < 0 ||
                channelIndex >= channels.length
            ) {
                return false;
            }
            const channel = channels[channelIndex];
            if (!channel || typeof channel !== 'object') return false;
            const u = route.nodes[i];
            const v = route.nodes[i + 1];
            const forward = channel.from === u && channel.to === v;
            const backward = channel.from === v && channel.to === u;
            if (result.directed ? !forward : !(forward || backward)) return false;
            expectedLength += nodeDistance(nodes[u], nodes[v]);
        }
        if (Math.abs(expectedLength - route.length) > 1e-6 * Math.max(1, expectedLength)) {
            return false;
        }

        // Одна и та же пара не должна встречаться дважды
        const key = `${route.from}:${route.to}`;
        if (pairKeys.has(key)) return false;
        pairKeys.add(key);
    }

    // Сохранённый результат должен покрывать все пары узлов
    const expectedPairs = result.ordered ? n * (n - 1) : (n * (n - 1)) / 2;
    return pairKeys.size === expectedPairs;
}

/**
 * Создаёт функцию чтения трафика из матрицы схемы. Проверяет все ячейки
 * в пределах числа узлов: отсутствующие ячейки считаются нулевыми,
 * отрицательные и нечисловые значения дают ошибку.
 *
 * @param {{ nodes?: object[], traffic?: object }} scheme
 * @returns {(i: number, j: number) => number}
 */
function createTrafficReader(scheme) {
    const nodes = scheme?.nodes || [];
    const matrix = scheme?.traffic?.matrix;

    if (!Array.isArray(matrix)) {
        throw new Error('В схеме нет матрицы трафика');
    }

    const readTraffic = (i, j) => {
        const row = matrix[i];
        const raw = Array.isArray(row) ? row[j] : undefined;
        if (raw === undefined || raw === null || raw === '') return 0;

        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0) {
            throw new Error('Матрица трафика содержит некорректные значения');
        }
        return value;
    };

    const n = nodes.length;
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            readTraffic(i, j);
        }
    }

    return readTraffic;
}

/**
 * Считает потоки в каналах по актуальным маршрутам и матрице трафика.
 * Для каждой пары (маршрута из routeResult.routes) её интенсивность
 * traffic.matrix[from][to] добавляется каждому каналу маршрута.
 * В текущей модели маршруты строятся для неупорядоченных пар, поэтому
 * симметричная ячейка матрицы учитывается один раз.
 *
 * Потоки возвращаются массивом по индексам scheme.channels: каналы,
 * не попавшие ни в один маршрут, получают 0. Единица измерения — как у
 * traffic.unit (по умолчанию «Мбит/с»).
 *
 * Бросает Error с русским текстом, если нет актуальных маршрутов,
 * отсутствует/повреждена матрица трафика или есть недостижимые пары
 * с ненулевым трафиком.
 *
 * @param {{ nodes?: object[], channels?: object[], traffic?: object }} scheme
 * @param {object} routeResult — результат computeRoutes для этой схемы
 * @returns {{ flows: number[], unit: string }}
 */
export function computeFlows(scheme, routeResult) {
    const nodes = scheme?.nodes || [];
    const channels = scheme?.channels || [];
    const unit =
        typeof scheme?.traffic?.unit === 'string' && scheme.traffic.unit
            ? scheme.traffic.unit
            : 'Мбит/с';

    if (!routeResult || !isValidRouteResult(routeResult, scheme)) {
        throw new Error('Сначала рассчитайте маршруты');
    }
    const readTraffic = createTrafficReader(scheme);

    // Пары без маршрута допустимы, только если их трафик нулевой
    const unroutedWithTraffic = [];
    for (const pair of routeResult.unreachable) {
        if (readTraffic(pair.from, pair.to) > 0) {
            unroutedWithTraffic.push(pair);
        }
    }

    if (unroutedWithTraffic.length > 0) {
        const nodeLabel = (index) => nodes[index]?.name || `УК${index + 1}`;
        const shown = unroutedWithTraffic
            .slice(0, 10)
            .map(({ from, to }) => `${nodeLabel(from)} → ${nodeLabel(to)}`);
        const rest = unroutedWithTraffic.length - shown.length;
        const tail = rest > 0 ? ` и ещё ${rest}` : '';
        throw new Error(
            'Невозможно рассчитать потоки: нет маршрута для пар с ненулевым трафиком: ' +
                shown.join(', ') +
                tail
        );
    }

    const flows = new Array(channels.length).fill(0);
    for (const route of routeResult.routes) {
        const value = readTraffic(route.from, route.to);
        if (value === 0) continue;
        for (const channelIndex of route.channels) {
            flows[channelIndex] += value;
        }
    }

    return { flows, unit };
}

/**
 * Проверяет сохранённый результат computeFlows на согласованность со схемой
 * и актуальными маршрутами: длина и значения массива flows, единица измерения
 * и совпадение с повторным расчётом. Используется при загрузке схемы с
 * сервера; невалидный результат игнорируется и его можно пересчитать.
 *
 * @param {*} result — значение поля flowResult схемы
 * @param {{ channels?: object[], nodes?: object[], traffic?: object }} scheme
 * @param {object} routeResult — валидный результат computeRoutes
 * @returns {boolean}
 */
export function isValidFlowResult(result, scheme, routeResult) {
    if (!result || typeof result !== 'object') return false;
    if (!Array.isArray(result.flows)) return false;

    const channels = scheme?.channels || [];
    if (result.flows.length !== channels.length) return false;
    if (
        !result.flows.every(
            (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
        )
    ) {
        return false;
    }

    const trafficUnit =
        typeof scheme?.traffic?.unit === 'string' && scheme.traffic.unit
            ? scheme.traffic.unit
            : 'Мбит/с';
    if (result.unit !== trafficUnit) return false;

    let expected;
    try {
        expected = computeFlows(scheme, routeResult);
    } catch {
        return false;
    }

    if (expected.flows.length !== result.flows.length) return false;
    for (let i = 0; i < result.flows.length; i++) {
        const saved = result.flows[i];
        const fresh = expected.flows[i];
        if (Math.abs(saved - fresh) > 1e-9 * Math.max(1, Math.abs(fresh))) {
            return false;
        }
    }
    return true;
}

// Допуск при сравнении потока и пропускной способности (погрешность float)
const BANDWIDTH_TOLERANCE = 1e-9;

/**
 * Переводит значение трафика из единицы traffic.unit в Мбит/с.
 * Поддерживаются «Мбит/с» и «Гбит/с» (1 Гбит/с = 1000 Мбит/с),
 * остальные значения трактуются как Мбит/с.
 *
 * @param {number} value
 * @param {string} [unit]
 * @returns {number}
 */
export function toMbps(value, unit = 'Мбит/с') {
    const num = Number(value);
    return unit === 'Гбит/с' ? num * 1000 : num;
}

/** Канал с корректными концами (индексы в пределах узлов, без петли). */
function isValidChannel(channel, nodeCount) {
    return (
        Boolean(channel) &&
        Number.isInteger(channel.from) &&
        Number.isInteger(channel.to) &&
        channel.from >= 0 &&
        channel.to >= 0 &&
        channel.from < nodeCount &&
        channel.to < nodeCount &&
        channel.from !== channel.to
    );
}

/** Тип канала пригоден как кандидат: корректные пропускная способность и цена. */
function isValidChannelType(type) {
    if (!type || type.id === undefined || type.id === null) return false;
    const bandwidth = Number(type.bandwidth);
    const price = Number(type.pricePerMeter);
    return (
        Number.isFinite(bandwidth) &&
        bandwidth > 0 &&
        Number.isFinite(price) &&
        price >= 0
    );
}

/** Достаточна ли пропускная способность для потока (с допуском на float). */
function isBandwidthSufficient(flowMbps, bandwidth) {
    if (!Number.isFinite(flowMbps) || !Number.isFinite(bandwidth) || bandwidth <= 0) {
        return false;
    }
    const tolerance =
        BANDWIDTH_TOLERANCE * Math.max(1, Math.abs(flowMbps), Math.abs(bandwidth));
    return flowMbps <= bandwidth + tolerance;
}

/**
 * Выбирает тип канала для потока: среди типов с достаточной пропускной
 * способностью — самый дешёвый (минимальная цена за метр), при равенстве
 * цены — с меньшей достаточной пропускной способностью, затем с меньшим id.
 * Возвращает тип или null, если подходящих типов нет.
 */
function selectChannelType(flowMbps, channelTypes) {
    let best = null;

    for (const type of channelTypes || []) {
        if (!isValidChannelType(type)) continue;
        const bandwidth = Number(type.bandwidth);
        if (!isBandwidthSufficient(flowMbps, bandwidth)) continue;

        if (best === null) {
            best = type;
            continue;
        }

        const price = Number(type.pricePerMeter);
        const bestPrice = Number(best.pricePerMeter);
        const bandwidthBetter = bandwidth < Number(best.bandwidth);
        const idBetter = type.id < best.id;

        if (
            price < bestPrice ||
            (price === bestPrice && (bandwidthBetter || (bandwidth === Number(best.bandwidth) && idBetter)))
        ) {
            best = type;
        }
    }

    return best;
}

/**
 * Строит отчёт о пропускной способности по каналам с корректными концами.
 * Для каждого канала: поток в Мбит/с (пересчитанный из flowResult.unit),
 * текущий тип, его пропускная способность, признак достаточности и
 * рекомендуемый тип (результат автоматического подбора). Каналы с
 * некорректными концами в отчёт не попадают.
 *
 * @param {{ nodes?: object[], channels?: object[], channelTypes?: object[] }} scheme
 * @param {{ flows: number[], unit?: string }} flowResult — актуальный результат computeFlows
 * @returns {Array<{
 *   channelIndex: number,
 *   flowMbps: number,
 *   typeFound: boolean,
 *   bandwidth: number|null,
 *   sufficient: boolean,
 *   recommendedTypeId: (number|string|null)
 * }>}
 */
export function computeCapacityReport(scheme, flowResult) {
    const nodes = scheme?.nodes || [];
    const channels = scheme?.channels || [];
    const channelTypes = scheme?.channelTypes || [];

    if (!flowResult || !Array.isArray(flowResult.flows)) {
        throw new Error('Сначала рассчитайте потоки');
    }
    if (flowResult.flows.length !== channels.length) {
        throw new Error('Потоки не согласованы с каналами схемы');
    }

    const unit = flowResult.unit || scheme?.traffic?.unit || 'Мбит/с';
    const report = [];

    for (let channelIndex = 0; channelIndex < channels.length; channelIndex++) {
        const channel = channels[channelIndex];
        if (!isValidChannel(channel, nodes.length)) continue;

        const flow = flowResult.flows[channelIndex];
        if (typeof flow !== 'number' || !Number.isFinite(flow) || flow < 0) {
            throw new Error('Потоки содержат некорректные значения');
        }

        const flowMbps = toMbps(flow, unit);
        const currentType =
            channelTypes.find((type) => type && type.id === channel.typeId) || null;
        const rawBandwidth = currentType ? Number(currentType.bandwidth) : NaN;
        const bandwidth =
            currentType && Number.isFinite(rawBandwidth) && rawBandwidth > 0
                ? rawBandwidth
                : null;
        const recommended = selectChannelType(flowMbps, channelTypes);

        report.push({
            channelIndex,
            flowMbps,
            typeFound: Boolean(currentType),
            bandwidth,
            sufficient:
                bandwidth !== null && isBandwidthSufficient(flowMbps, bandwidth),
            recommendedTypeId: recommended ? recommended.id : null,
        });
    }

    return report;
}

/**
 * Автоматически назначает каналам типы с достаточной пропускной способностью.
 * Для каждого канала с корректными концами выбирается самый дешёвый тип,
 * который выдерживает поток (см. selectChannelType); каналы с некорректными
 * концами не меняются. Если хотя бы для одного канала подходящего типа нет,
 * назначение не применяется и бросается Error со списком таких каналов и
 * требуемым потоком.
 *
 * @param {{ nodes?: object[], channels?: object[], channelTypes?: object[] }} scheme
 * @param {{ flows: number[], unit?: string }} flowResult — актуальный результат computeFlows
 * @returns {{ channels: object[], changedCount: number }}
 */
export function autoAssignChannelTypes(scheme, flowResult) {
    const nodes = scheme?.nodes || [];
    const channels = scheme?.channels || [];
    const channelTypes = scheme?.channelTypes || [];

    if (channelTypes.length === 0) {
        throw new Error(
            'В схеме нет типов каналов — назначить пропускные способности невозможно'
        );
    }

    const report = computeCapacityReport(scheme, flowResult);
    const failed = report.filter((row) => row.recommendedTypeId === null);

    if (failed.length > 0) {
        const nodeLabel = (index) => nodes[index]?.name || `УК${index + 1}`;
        const shown = failed.slice(0, 10).map((row) => {
            const channel = channels[row.channelIndex];
            return `${nodeLabel(channel.from)} → ${nodeLabel(channel.to)} (${row.flowMbps.toFixed(2)} Мбит/с)`;
        });
        const rest = failed.length - shown.length;
        const tail = rest > 0 ? ` и ещё ${rest}` : '';
        throw new Error(
            'Невозможно назначить пропускные способности: нет типа канала с достаточной пропускной способностью для каналов: ' +
                shown.join(', ') +
                tail
        );
    }

    const reportByIndex = new Map(report.map((row) => [row.channelIndex, row]));
    let changedCount = 0;
    const nextChannels = channels.map((channel, index) => {
        const row = reportByIndex.get(index);
        if (!row || channel.typeId === row.recommendedTypeId) return channel;
        changedCount += 1;
        return { ...channel, typeId: row.recommendedTypeId };
    });

    return { channels: nextChannels, changedCount };
}

// Модели задержек компонентов сети (системы массового обслуживания)
export const DELAY_MODEL_MM1 = 'MM1';
export const DELAY_MODEL_MD1 = 'MD1';
export const DEFAULT_DELAY_MODEL = DELAY_MODEL_MM1;

// Размер пакета: 1 кБ = 1024 байта, 1 Мбит = 10^6 бит
const BYTES_PER_KB = 1024;
const BITS_PER_MBIT = 1_000_000;

/**
 * Переводит размер пакета из кБ в Мбит.
 * Используется соглашение 1 кБ = 1024 байта, 1 Мбит = 10^6 бит.
 *
 * @param {number} packetSizeKb
 * @returns {number}
 */
export function packetSizeToMbit(packetSizeKb) {
    return (Number(packetSizeKb) * BYTES_PER_KB * 8) / BITS_PER_MBIT;
}

/**
 * Строго ли пропускная способность больше нагрузки: для конечной задержки
 * очереди нужно capacity > load (равенство даёт бесконечную очередь).
 */
function hasQueueCapacity(load, capacity) {
    if (!Number.isFinite(load) || !Number.isFinite(capacity) || capacity <= 0) {
        return false;
    }
    const tolerance =
        BANDWIDTH_TOLERANCE * Math.max(1, Math.abs(load), Math.abs(capacity));
    return capacity - load > tolerance;
}

/**
 * Считает нагрузку на каждый узел: сумму интенсивностей трафика всех
 * маршрутов, в которых узел встречается (включая узлы-источники и
 * получатели). Результат — массив в Мбит/с по индексам scheme.nodes.
 *
 * @param {{ nodes?: object[], traffic?: object }} scheme
 * @param {object} routeResult — результат computeRoutes для этой схемы
 * @returns {number[]}
 */
export function computeNodeLoads(scheme, routeResult) {
    const nodes = scheme?.nodes || [];
    const unit =
        typeof scheme?.traffic?.unit === 'string' && scheme.traffic.unit
            ? scheme.traffic.unit
            : 'Мбит/с';

    if (!routeResult || !isValidRouteResult(routeResult, scheme)) {
        throw new Error('Сначала рассчитайте маршруты');
    }

    const readTraffic = createTrafficReader(scheme);
    const loads = new Array(nodes.length).fill(0);

    for (const route of routeResult.routes) {
        const value = readTraffic(route.from, route.to);
        if (value === 0) continue;
        const loadMbps = toMbps(value, unit);
        for (const nodeIndex of route.nodes) {
            loads[nodeIndex] += loadMbps;
        }
    }

    return loads;
}

/**
 * Считает задержки пакета в каналах и узлах по актуальным маршрутам,
 * потокам и типам. По умолчанию модель M/M/1:
 *   канал: t = S / (bandwidth - flow),
 *   узел:  t = S / (speed - load);
 * для модели M/D/1:
 *   t = S / (2·C) + S / (2·(C - f)).
 * S — размер пакета в Мбит, C и f — в Мбит/с; результат задержек — в мс.
 *
 * Для конечной задержки требуется строгий запас: bandwidth > flow и
 * speed > load (равенство и перегрузка — ошибка со списком элементов).
 * Узлы учитывают все узлы маршрута, включая источник и получателя.
 *
 * @param {{ nodes?: object[], channels?: object[], channelTypes?: object[],
 *   nodeTypes?: object[], traffic?: object, packetSizeKb?: number }} scheme
 * @param {object} routeResult — актуальный результат computeRoutes
 * @param {object} flowResult — актуальный результат computeFlows
 * @param {{ model?: string }} [options]
 * @returns {{
 *   model: string,
 *   packetSizeMbit: number,
 *   channels: Array<{ channelIndex: number, flowMbps: number, bandwidth: number, delayMs: number }>,
 *   nodes: Array<{ nodeIndex: number, loadMbps: number, speed: number, delayMs: number }>
 * }}
 */
export function computeDelays(scheme, routeResult, flowResult, options = {}) {
    const model = options.model ?? DEFAULT_DELAY_MODEL;

    if (model !== DELAY_MODEL_MM1 && model !== DELAY_MODEL_MD1) {
        throw new Error('Неизвестная модель задержек');
    }
    if (!routeResult || !isValidRouteResult(routeResult, scheme)) {
        throw new Error('Сначала рассчитайте маршруты');
    }
    if (!flowResult || !isValidFlowResult(flowResult, scheme, routeResult)) {
        throw new Error('Сначала рассчитайте потоки');
    }

    const nodes = scheme?.nodes || [];
    const channels = scheme?.channels || [];
    const channelTypes = scheme?.channelTypes || [];
    const nodeTypes = scheme?.nodeTypes || [];
    const trafficUnit =
        typeof scheme?.traffic?.unit === 'string' && scheme.traffic.unit
            ? scheme.traffic.unit
            : 'Мбит/с';

    const packetMbit = packetSizeToMbit(scheme?.packetSizeKb);
    if (!Number.isFinite(packetMbit) || packetMbit <= 0) {
        throw new Error('Размер пакета должен быть числом > 0 (кБ)');
    }

    const nodeLoads = computeNodeLoads(scheme, routeResult);
    const nodeLabel = (index) => nodes[index]?.name || `УК${index + 1}`;
    const problems = [];
    const channelDelays = [];
    const nodeDelays = [];

    for (let channelIndex = 0; channelIndex < channels.length; channelIndex++) {
        const channel = channels[channelIndex];
        if (!isValidChannel(channel, nodes.length)) continue;

        const flow = flowResult.flows[channelIndex];
        if (typeof flow !== 'number' || !Number.isFinite(flow) || flow < 0) {
            throw new Error('Потоки содержат некорректные значения');
        }
        const flowMbps = toMbps(flow, flowResult.unit || trafficUnit);

        const channelType = channelTypes.find(
            (type) => type && type.id === channel.typeId
        );
        const bandwidth = channelType ? Number(channelType.bandwidth) : NaN;
        const channelName = `${nodeLabel(channel.from)} → ${nodeLabel(channel.to)}`;

        if (!channelType || !Number.isFinite(bandwidth) || bandwidth <= 0) {
            problems.push(
                `канал ${channelName}: тип канала не найден или некорректная пропускная способность`
            );
            continue;
        }
        if (!hasQueueCapacity(flowMbps, bandwidth)) {
            problems.push(
                `канал ${channelName}: поток ${flowMbps.toFixed(2)} Мбит/с, пропускная способность ${bandwidth.toFixed(2)} Мбит/с`
            );
            continue;
        }

        const delaySeconds =
            model === DELAY_MODEL_MD1
                ? packetMbit / (2 * bandwidth) +
                  packetMbit / (2 * (bandwidth - flowMbps))
                : packetMbit / (bandwidth - flowMbps);

        channelDelays.push({
            channelIndex,
            flowMbps,
            bandwidth,
            delayMs: delaySeconds * 1000,
        });
    }

    for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex++) {
        const node = nodes[nodeIndex];
        const loadMbps = nodeLoads[nodeIndex];
        const nodeType = nodeTypes.find((type) => type && type.id === node?.typeId);
        const speed = nodeType ? Number(nodeType.speed) : NaN;

        if (!nodeType || !Number.isFinite(speed) || speed <= 0) {
            problems.push(
                `узел ${nodeLabel(nodeIndex)}: тип узла не найден или некорректная пропускная способность`
            );
            continue;
        }
        if (!hasQueueCapacity(loadMbps, speed)) {
            problems.push(
                `узел ${nodeLabel(nodeIndex)}: нагрузка ${loadMbps.toFixed(2)} Мбит/с, пропускная способность ${speed.toFixed(2)} Мбит/с`
            );
            continue;
        }

        const delaySeconds =
            model === DELAY_MODEL_MD1
                ? packetMbit / (2 * speed) + packetMbit / (2 * (speed - loadMbps))
                : packetMbit / (speed - loadMbps);

        nodeDelays.push({
            nodeIndex,
            loadMbps,
            speed,
            delayMs: delaySeconds * 1000,
        });
    }

    if (problems.length > 0) {
        const shown = problems.slice(0, 10);
        const rest = problems.length - shown.length;
        const tail = rest > 0 ? ` и ещё ${rest}` : '';
        throw new Error('Невозможно рассчитать задержки: ' + shown.join('; ') + tail);
    }

    return {
        model,
        packetSizeMbit: packetMbit,
        channels: channelDelays,
        nodes: nodeDelays,
    };
}

/**
 * Суммарная интенсивность трафика по всем маршрутам в Мбит/с.
 * Каждый маршрут (в текущей модели — неупорядоченная пара) учитывается
 * один раз; недостижимые пары с ненулевым трафиком не входят.
 *
 * @param {{ nodes?: object[], traffic?: object }} scheme
 * @param {object} routeResult — актуальный результат computeRoutes
 * @returns {number}
 */
export function computeTotalTrafficMbps(scheme, routeResult) {
    const unit =
        typeof scheme?.traffic?.unit === 'string' && scheme.traffic.unit
            ? scheme.traffic.unit
            : 'Мбит/с';

    if (!routeResult || !isValidRouteResult(routeResult, scheme)) {
        throw new Error('Сначала рассчитайте маршруты');
    }

    const readTraffic = createTrafficReader(scheme);
    let total = 0;
    for (const route of routeResult.routes) {
        total += toMbps(readTraffic(route.from, route.to), unit);
    }
    return total;
}

/**
 * Средняя задержка пакета по сети: средневзвешенная по трафику сумма
 * задержек в каналах и узлах.
 *
 * T = (Σ_каналы flowMbps · delayMs + Σ_узлы loadMbps · delayMs) / totalTrafficMbps,
 * где totalTrafficMbps — суммарный трафик по маршрутам. Эквивалентно
 * средневзвешенной задержке по всем маршрутам.
 *
 * При суммарном трафике 0 значения задержек возвращаются как null.
 * Использует delayReport, посчитанный для выбранной модели СМО.
 *
 * @param {{ nodes?: object[], traffic?: object }} scheme
 * @param {object} routeResult — актуальный результат computeRoutes
 * @param {{ channels: object[], nodes: object[] }} delayReport — результат computeDelays
 * @returns {{
 *   totalTrafficMbps: number,
 *   averageDelayMs: (number|null),
 *   channelDelayMs: (number|null),
 *   nodeDelayMs: (number|null)
 * }}
 */
export function computeAverageDelay(scheme, routeResult, delayReport) {
    if (!routeResult || !isValidRouteResult(routeResult, scheme)) {
        throw new Error('Сначала рассчитайте маршруты');
    }
    if (
        !delayReport ||
        !Array.isArray(delayReport.channels) ||
        !Array.isArray(delayReport.nodes)
    ) {
        throw new Error('Сначала рассчитайте задержки');
    }

    const totalTrafficMbps = computeTotalTrafficMbps(scheme, routeResult);

    let channelWeighted = 0;
    for (const row of delayReport.channels) {
        if (
            typeof row?.flowMbps !== 'number' ||
            !Number.isFinite(row.flowMbps) ||
            typeof row?.delayMs !== 'number' ||
            !Number.isFinite(row.delayMs)
        ) {
            throw new Error('Результат расчёта задержек повреждён');
        }
        channelWeighted += row.flowMbps * row.delayMs;
    }

    let nodeWeighted = 0;
    for (const row of delayReport.nodes) {
        if (
            typeof row?.loadMbps !== 'number' ||
            !Number.isFinite(row.loadMbps) ||
            typeof row?.delayMs !== 'number' ||
            !Number.isFinite(row.delayMs)
        ) {
            throw new Error('Результат расчёта задержек повреждён');
        }
        nodeWeighted += row.loadMbps * row.delayMs;
    }

    if (!(totalTrafficMbps > 0)) {
        return {
            totalTrafficMbps,
            averageDelayMs: null,
            channelDelayMs: null,
            nodeDelayMs: null,
        };
    }

    const channelDelayMs = channelWeighted / totalTrafficMbps;
    const nodeDelayMs = nodeWeighted / totalTrafficMbps;

    return {
        totalTrafficMbps,
        averageDelayMs: channelDelayMs + nodeDelayMs,
        channelDelayMs,
        nodeDelayMs,
    };
}

/**
 * Считает стоимость сети:
 *   узлы:    Σ price типа узла;
 *   каналы:  Σ pricePerMeter типа канала × длина канала (евклидово расстояние
 *            между координатами узлов в метрах).
 * Учитываются все узлы и все каналы с корректными концами (включая каналы
 * без потока); каналы с некорректными концами пропускаются.
 *
 * Бросает Error со списком проблемных элементов, если у узла/канала не
 * найден тип, цена некорректна или координаты узла не являются числами.
 *
 * @param {{ nodes?: object[], channels?: object[], nodeTypes?: object[],
 *   channelTypes?: object[] }} scheme
 * @returns {{ nodesCost: number, channelsCost: number, totalCost: number }}
 */
export function computeCost(scheme) {
    const nodes = scheme?.nodes || [];
    const channels = scheme?.channels || [];
    const nodeTypes = scheme?.nodeTypes || [];
    const channelTypes = scheme?.channelTypes || [];
    const nodeLabel = (index) => nodes[index]?.name || `УК${index + 1}`;
    const problems = [];

    let nodesCost = 0;
    for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex++) {
        const node = nodes[nodeIndex];
        const nodeType = nodeTypes.find((type) => type && type.id === node?.typeId);
        const price = nodeType ? Number(nodeType.price) : NaN;

        if (!nodeType || !Number.isFinite(price) || price < 0) {
            problems.push(
                `узел ${nodeLabel(nodeIndex)}: тип узла не найден или некорректная цена`
            );
        } else {
            nodesCost += price;
        }

        if (
            !Number.isFinite(Number(node?.x)) ||
            !Number.isFinite(Number(node?.y))
        ) {
            problems.push(`узел ${nodeLabel(nodeIndex)}: некорректные координаты`);
        }
    }

    let channelsCost = 0;
    for (let channelIndex = 0; channelIndex < channels.length; channelIndex++) {
        const channel = channels[channelIndex];
        if (!isValidChannel(channel, nodes.length)) continue;

        const channelName = `${nodeLabel(channel.from)} → ${nodeLabel(channel.to)}`;
        const channelType = channelTypes.find(
            (type) => type && type.id === channel.typeId
        );
        const pricePerMeter = channelType ? Number(channelType.pricePerMeter) : NaN;

        if (!channelType || !Number.isFinite(pricePerMeter) || pricePerMeter < 0) {
            problems.push(
                `канал ${channelName}: тип канала не найден или некорректная цена за метр`
            );
            continue;
        }

        const length = nodeDistance(nodes[channel.from], nodes[channel.to]);
        channelsCost += pricePerMeter * length;
    }

    if (problems.length > 0) {
        const shown = problems.slice(0, 10);
        const rest = problems.length - shown.length;
        const tail = rest > 0 ? ` и ещё ${rest}` : '';
        throw new Error(
            'Невозможно рассчитать стоимость: ' + shown.join('; ') + tail
        );
    }

    return {
        nodesCost,
        channelsCost,
        totalCost: nodesCost + channelsCost,
    };
}
