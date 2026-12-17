"""Сохранение и загрузка результата расчёта потоков (поле flowResult)."""

import math


def make_route_result():
    """Результат расчёта маршрутов для sample_payload (два узла, один канал)."""
    return {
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


def test_flow_result_saved_and_loaded(client, sample_payload, read_stored_scheme):
    """flowResult из update-scheme пишется в nodes.json и возвращается get-scheme."""
    flow_result = {'flows': [7], 'unit': 'Мбит/с'}
    updated = {
        **sample_payload,
        'routeResult': make_route_result(),
        'flowResult': flow_result,
    }
    client.post('/create-scheme', json=sample_payload)

    response = client.post('/update-scheme', json=updated)

    assert response.status_code == 200
    assert read_stored_scheme('Тестовая схема') == updated

    response = client.get('/get-scheme', params={'scheme_name': 'Тестовая схема'})
    assert response.status_code == 200
    assert response.json()['scheme']['flowResult'] == flow_result


def test_update_without_flow_result_removes_saved_flows(
    client, sample_payload, read_stored_scheme
):
    """Сохранение схемы без flowResult удаляет ранее сохранённые потоки."""
    route_result = make_route_result()
    with_flows = {
        **sample_payload,
        'routeResult': route_result,
        'flowResult': {'flows': [7], 'unit': 'Мбит/с'},
    }
    client.post('/create-scheme', json=with_flows)

    updated = {**sample_payload, 'routeResult': route_result}
    response = client.post('/update-scheme', json=updated)

    assert response.status_code == 200
    stored = read_stored_scheme('Тестовая схема')
    assert 'flowResult' not in stored
    assert stored['routeResult'] == route_result
