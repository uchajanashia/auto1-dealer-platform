"""Create local service identities. No credentials or response bodies are logged."""
import base64
import json
import os
import time
import urllib.error
import urllib.request

auth = base64.b64encode(
    ("bootstrap:" + os.environ["RABBITMQ_ADMIN_PASSWORD"]).encode()
).decode()

def put(path, payload):
    request = urllib.request.Request(
        "http://rabbitmq:15672/api/" + path,
        data=json.dumps(payload).encode(), method="PUT",
        headers={"Authorization": "Basic " + auth, "Content-Type": "application/json"},
    )
    for attempt in range(12):
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                if response.status not in (201, 204):
                    raise RuntimeError("RabbitMQ bootstrap request failed")
                return
        except urllib.error.HTTPError as error:
            if error.code < 500:
                raise RuntimeError("Broker initialization rejected; check local configuration") from None
        except (urllib.error.URLError, TimeoutError):
            pass
        if attempt < 11:
            time.sleep(2)
    raise RuntimeError("Broker management API did not become ready") from None

put("vhosts/auto1", {})
for service in ("core", "manheim", "copart", "iaa", "analytics"):
    password = os.environ[service.upper() + "_BROKER_PASSWORD"]
    if len(password) != 64 or any(c not in "0123456789abcdefABCDEF" for c in password):
        raise RuntimeError("Generate local credentials using infra/new-local-env.ps1")
    user = "auto1_" + service
    put("users/" + user, {"password": password, "tags": ""})
    own = "^auto1\\." + service + "\\..*"
    if service == "core":
        read = "^auto1\\.(core|manheim|copart|iaa)\\..*"
        write = "^auto1\\.(core|manheim|copart|iaa)\\..*"
    elif service == "analytics":
        read, write = "^auto1\\.(analytics|core)\\..*", own
    else:
        read, write = own, own
    put("permissions/auto1/" + user, {"configure": own, "write": write, "read": read})
print("Local broker identities configured.")
