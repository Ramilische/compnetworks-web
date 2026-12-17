// Общие константы, фабрики и утилиты формы «Проектирование компьютерной сети».

export const uid = () => Math.random().toString(36).slice(2, 9);

// Следующее свободное имя узла вида «УК<n>» (с учётом ручных переименований)
export const nextNodeName = (nodes) => {
    let max = 0;
    nodes.forEach((n) => {
        const m = /^УК(\d+)$/.exec(n.name);
        if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return `УК${max + 1}`;
};

export const makeNode = (name) => ({ id: uid(), name, x: '', y: '' });
export const makeChannel = () => ({ id: uid(), name: '', bandwidth: '', price: '' });
export const makeNodeType = () => ({ id: uid(), name: '', speed: '', price: '' });

// Стартовый набор узлов (новые id при каждом вызове — для initial state и сброса)
export const initialNodes = () => [makeNode('УК1'), makeNode('УК2'), makeNode('УК3')];

export const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

export const MAX_NODES = 10000;
export const MAX_CHANNELS = 10000;
export const MAX_NODE_TYPES = 10000;

// Разрешены только буквы, цифры, пробелы, дефис и подчёркивание
export const SCHEME_NAME_PATTERN = /^[\p{L}\p{N}\s_-]+$/u;

// Размер пакета для всей сети (кБ) — значение по умолчанию
export const DEFAULT_PACKET_SIZE_KB = 32;

// Базовый URL API. В production-сборке используется относительный «/api/»
// (см. frontend/.env.production и nginx-прокси на /api/); в dev по умолчанию —
// локальный backend. Переопределяется переменной VITE_API_URL.
const envApiUrl = import.meta.env?.VITE_API_URL;
export const API_URL = envApiUrl || 'http://localhost:1234/api/';
export const CREATE_SCHEME_URL = API_URL + 'create-scheme';
