curl -v -X POST \
  https://api.tjcoder.com/messages/slack \
  -H 'Content-Type: application/json' \
  -d '{
    "token": "'"${SLACK_VERIFICATION_TOKEN}"'",
    "team_id": "T08999XM3LY",
    "api_app_id": "A09J8EJ1648",
    "event": {
        "client_msg_id": "test_message_12345",
        "type": "message",
        "text": "Hello Ergo, this is a test message from a user.",
        "user": "U088DSKB9NJ",
        "ts": "'$(date +%s.%6N)'",
        "team": "T08999XM3LY",
        "channel": "C088LCR3AP5",
        "event_ts": "'$(date +%s.%6N)'",
        "channel_type": "channel"
    },
    "type": "event_callback",
    "event_id": "Ev'$(date +%s%N)'",
    "event_time": '$(date +%s)',
    "authed_users": [
        "U09HC5YSMK7"
    ],
    "authorizations": [
        {
            "enterprise_id": null,
            "team_id": "T08999XM3LY",
            "user_id": "U09HC5YSMK7",
            "is_bot": true,
            "installed_team_id": "T08999XM3LY",
            "app_id": "A09J8EJ1648"
        }
    ],
    "is_ext_shared_channel": false,
    "event_context": "EC'$(date +%s%N)'"
}'