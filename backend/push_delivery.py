"""Optional Expo push outbox. Personal details stay inside the authenticated inbox."""

import os

import psycopg
import requests
from campus_operations import query


def deliver_one(database_url, post=requests.post):
    with psycopg.connect(database_url) as connection:
        rows = query(
            connection,
            "select * from notification_deliveries where status='pending' and next_attempt_at<=now() order by id for update skip locked limit 1",
        )
        if not rows:
            return False
        delivery = rows[0]
        rows = query(
            connection,
            "select d.token from push_devices d join auth_sessions s on s.id=d.session_id join users u on u.id=d.user_id "
            "join user_notifications n on n.id=%s and n.user_id=d.user_id "
            "where d.token=%s and d.enabled and s.revoked_at is null and s.expires_at>now() and u.status='active' and n.created_at>=d.updated_at",
            (delivery["notification_id"], delivery["device_token"]),
        )
        if not rows:
            query(
                connection,
                "update notification_deliveries set status='cancelled' where id=%s",
                (delivery["id"],),
            )
            return True
        headers = {"Content-Type": "application/json"}
        if os.getenv("EXPO_ACCESS_TOKEN"):
            headers["Authorization"] = "Bearer " + os.environ["EXPO_ACCESS_TOKEN"]
        attempt = delivery["attempts"] + 1
        try:
            response = post(
                "https://exp.host/--/api/v2/push/send",
                json={
                    "to": rows[0]["token"],
                    "title": "Eco-loop Campus",
                    "body": "Bạn có cập nhật mới. Mở ứng dụng để xem.",
                    "sound": "default",
                    "channelId": "ecoloop",
                    "data": {"notificationId": str(delivery["notification_id"])},
                },
                headers=headers,
                timeout=8,
            )
            response.raise_for_status()
            ticket = response.json().get("data", {})
            if ticket.get("status") != "ok":
                raise ValueError(
                    ticket.get("details", {}).get("error", "PROVIDER_REJECTED")
                )
            query(
                connection,
                "update notification_deliveries set status='sent',attempts=%s,provider_ticket=%s,last_error='' where id=%s",
                (attempt, str(ticket.get("id", "")), delivery["id"]),
            )
        except (
            requests.RequestException,
            ValueError,
            TypeError,
            AttributeError,
        ) as error:
            # Never persist provider response bodies, device tokens or credentials in logs.
            code = (
                "DEVICE_NOT_REGISTERED"
                if str(error) == "DeviceNotRegistered"
                else "PUSH_PROVIDER_UNAVAILABLE"
            )
            failed = attempt >= 5 or code == "DEVICE_NOT_REGISTERED"
            query(
                connection,
                "update notification_deliveries set status=%s,attempts=%s,last_error=%s,next_attempt_at=now()+(%s * interval '1 second') where id=%s",
                (
                    "failed" if failed else "pending",
                    attempt,
                    code,
                    min(3600, 30 * 2**attempt),
                    delivery["id"],
                ),
            )
            if code == "DEVICE_NOT_REGISTERED":
                query(
                    connection,
                    "update push_devices set enabled=false where token=%s",
                    (delivery["device_token"],),
                )
    return True
