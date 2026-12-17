"""Сохранение и загрузка результата расчёта маршрутов (поле routeResult)."""

import math


def test_route_result_saved_and_loaded(client, sample_payload, read_stored_scheme):
    """routeResult из update-scheme пишется в nodes.json и возвращается get-scheme."""
    route_result = {
        'routes': [
            {
                'from': 0,
                'to': 1,
                'nodes': [0, 1],
                'channels': [0],
                'length': math.hypot(20, 20),
            }
        ],
        'unreachable': [],
        'ignoredChannels': [],
        'directed': False,
        'ordered': False,
    }
    client.post('/create-scheme', json=sample_payload)
    updated = {**sample_payload, 'routeResult': route_result}

    response = client.post('/update-scheme', json=updated)

    assert response.status_code == 200
    assert read_stored_scheme('Тестовая схема') == updated

    response = client.get('/get-scheme', params={'scheme_name': 'Тестовая схема'})
    assert response.status_code == 200
    assert response.json()['scheme']['routeResult'] == route_result


def test_update_without_route_result_removes_saved_routes(
    client, sample_payload, read_stored_scheme
):
    """Сохранение схемы без routeResult удаляет ранее сохранённые маршруты."""
    with_routes = {**sample_payload, 'routeResult': {'routes': []}}
    client.post('/create-scheme', json=with_routes)

    response = client.post('/update-scheme', json=sample_payload)

    assert response.status_code == 200
    assert 'routeResult' not in read_stored_scheme('Тестовая схема')
