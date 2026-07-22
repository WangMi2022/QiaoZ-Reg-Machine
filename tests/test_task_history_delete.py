from sqlmodel import Session

from application.tasks import (
    TASK_STATUS_RUNNING,
    TASK_STATUS_SUCCEEDED,
    append_task_event,
    create_register_task,
    delete_task,
    get_task,
    list_task_events,
)
from core.db import TaskModel, engine


def _set_task_status(task_id: str, status: str) -> None:
    with Session(engine) as session:
        task = session.get(TaskModel, task_id)
        assert task is not None
        task.status = status
        session.add(task)
        session.commit()


def test_delete_terminal_task_removes_task_and_events():
    task = create_register_task({"platform": "chatgpt", "count": 1})
    task_id = task["id"]
    append_task_event(task_id, "line 1")
    append_task_event(task_id, "line 2")
    _set_task_status(task_id, TASK_STATUS_SUCCEEDED)

    deleted = delete_task(task_id)

    assert deleted is not None
    assert deleted["id"] == task_id
    assert deleted["deleted"] is True
    assert get_task(task_id) is None
    assert list_task_events(task_id) == []


def test_delete_running_task_is_rejected_by_api(client):
    task = create_register_task({"platform": "chatgpt", "count": 1})
    task_id = task["id"]
    _set_task_status(task_id, TASK_STATUS_RUNNING)

    response = client.delete(f"/api/tasks/{task_id}")

    assert response.status_code == 409
    assert "只能删除已结束任务" in response.text
    assert get_task(task_id) is not None


def test_delete_terminal_task_api_returns_deleted_record(client):
    task = create_register_task({"platform": "chatgpt", "count": 1})
    task_id = task["id"]
    append_task_event(task_id, "line 1")
    _set_task_status(task_id, TASK_STATUS_SUCCEEDED)

    response = client.delete(f"/api/tasks/{task_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == task_id
    assert body["deleted"] is True
    assert get_task(task_id) is None
    assert list_task_events(task_id) == []
