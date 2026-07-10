/*
 * Dry Run — Phase 5 PoC Firmware
 * ESP32 DevKit-C + 6 hobby servos, one per main arm joint (joint_1..joint_6),
 * controlled over Wi-Fi via a small HTTP API.
 *
 * Scope note: this is a proof-of-concept for the electrical schematic
 * deliverable, not the full production controller. Joint limits here are a
 * uniform, conservative -90..+90 degree sweep — the real per-joint limits
 * (from public/6_dof_arm.urdf) are enforced in the browser simulator's
 * safety gate (lib/commands/safetyGate.ts), not here. The point of this
 * firmware is to show the arm's structured joint commands mapping straight
 * onto real PWM signals, matching the same joint_1..joint_6 naming used
 * throughout the software pipeline.
 *
 * No external servo library required — servo PWM (50Hz, 500-2500us pulse)
 * is generated directly with the ESP32's built-in LEDC hardware PWM
 * peripheral, so nothing beyond the standard ESP32 Arduino core is needed.
 *
 * POWER NOTE (simulation vs. a real build):
 * This Wokwi diagram powers all 6 servos from the ESP32 board's 5V/GND
 * pins for simulation simplicity. On a REAL build, servos must be powered
 * from a separate external 5-6V supply sharing a common ground with the
 * ESP32 — the dev board's onboard regulator cannot supply 6 servos under
 * real load. See ARCHITECTURE.md (Phase 5) for the full reasoning.
 *
 * WI-FI / SERIAL STARTUP ORDER:
 * Wi-Fi connects in the background, not in a blocking loop in setup().
 * Servo PWM and the Serial API are ready the instant the sketch boots, so
 * the free-tier-friendly Serial path below never waits on Wi-Fi (which can
 * be slow or fail in the simulator) before it starts working.
 *
 * HTTP API (needs Wokwi's paid Private Gateway to reach from your own
 * browser — see the Serial API below for a testing path that works on
 * Wokwi's free tier):
 *   GET /            -> status page
 *   GET /state       -> current joint angles as JSON
 *   GET /move?joint_1=45&joint_3=-20&...  -> set one or more joints (degrees)
 *
 * SERIAL API (type into Wokwi's Serial Monitor input box, press Enter):
 *   joint_1:45          -> set a single joint to 45 degrees
 *   10,-20,30,0,15,0    -> set all six joints at once, in joint_1..joint_6 order
 *   state               -> print current joint angles as JSON
 */

#include <WiFi.h>
#include <WebServer.h>

// Wokwi's simulated open Wi-Fi network — swap for your real SSID/password
// on actual hardware.
const char* WIFI_SSID = "Wokwi-GUEST";
const char* WIFI_PASSWORD = "";

// Pin-mapping table (see ARCHITECTURE.md Phase 5). GPIOs chosen to avoid
// ESP32 strapping pins (0, 2, 12, 15) and input-only pins (34-39).
const int NUM_JOINTS = 6;
const int SERVO_PINS[NUM_JOINTS]   = { 13, 14, 27, 26, 25, 33 };
const char* JOINT_NAMES[NUM_JOINTS] = { "joint_1", "joint_2", "joint_3", "joint_4", "joint_5", "joint_6" };

const int PWM_FREQ_HZ   = 50;   // standard hobby servo refresh rate
const int PWM_RES_BITS  = 16;   // fine-grained duty resolution
const uint32_t PWM_MAX  = (1UL << PWM_RES_BITS) - 1;
const float PULSE_MIN_US = 500.0;   // pulse width at -90 degrees
const float PULSE_MAX_US = 2500.0;  // pulse width at +90 degrees
const float PWM_PERIOD_US = 1000000.0 / PWM_FREQ_HZ; // 20000us at 50Hz

float currentAngles[NUM_JOINTS] = { 0, 0, 0, 0, 0, 0 };

WebServer server(80);

// Wi-Fi/HTTP startup state — advanced from loop(), never blocks it.
bool wifiConnected = false;
bool serverStarted = false;

int jointIndexByName(const String& name) {
  for (int i = 0; i < NUM_JOINTS; i++) {
    if (name.equalsIgnoreCase(JOINT_NAMES[i])) return i;
  }
  return -1;
}

void setJointDeg(int index, float deg) {
  deg = constrain(deg, -90.0, 90.0);
  currentAngles[index] = deg;

  float t = (deg + 90.0) / 180.0; // 0..1
  float pulseUs = PULSE_MIN_US + t * (PULSE_MAX_US - PULSE_MIN_US);
  uint32_t duty = (uint32_t)((pulseUs / PWM_PERIOD_US) * PWM_MAX);

  ledcWrite(SERVO_PINS[index], duty); // Arduino-ESP32 core v3.x LEDC API is pin-based, not channel-based
}

String buildStateJson() {
  String json = "{\"ok\":true,\"joints\":{";
  for (int i = 0; i < NUM_JOINTS; i++) {
    json += "\"" + String(JOINT_NAMES[i]) + "\":" + String(currentAngles[i], 1);
    if (i < NUM_JOINTS - 1) json += ",";
  }
  json += "}}";
  return json;
}

void handleRoot() {
  String html =
    "<h1>Dry Run &mdash; Vantage Arm PoC</h1>"
    "<p>GET /move?joint_1=45&amp;joint_3=-20 &hellip; (degrees, -90 to 90)</p>"
    "<p>GET /state for current joint angles</p>";
  server.send(200, "text/html", html);
}

void handleMove() {
  bool moved = false;
  for (int i = 0; i < server.args(); i++) {
    int idx = jointIndexByName(server.argName(i));
    if (idx >= 0) {
      setJointDeg(idx, server.arg(i).toFloat());
      moved = true;
    }
  }
  if (!moved) {
    server.send(400, "application/json", "{\"ok\":false,\"reason\":\"no known joint parameter supplied\"}");
    return;
  }
  server.send(200, "application/json", buildStateJson());
}

void handleState() {
  server.send(200, "application/json", buildStateJson());
}

// Free-tier-friendly alternative to the HTTP API: type a command into
// Wokwi's Serial Monitor input box and press Enter. No Wi-Fi/gateway
// needed — this is the recommended way to demo movement in Wokwi's free
// simulator, since reaching the HTTP server from your own browser requires
// the paid Private Gateway upgrade.
void handleSerialLine(String line) {
  line.trim();
  if (line.length() == 0) return;

  if (line.equalsIgnoreCase("state")) {
    Serial.println(buildStateJson());
    return;
  }

  int colonIdx = line.indexOf(':');
  if (colonIdx > 0) {
    // Single-joint form: "joint_1:45"
    String name = line.substring(0, colonIdx);
    float deg = line.substring(colonIdx + 1).toFloat();
    int idx = jointIndexByName(name);
    if (idx < 0) {
      Serial.println("{\"ok\":false,\"reason\":\"unknown joint name\"}");
      return;
    }
    setJointDeg(idx, deg);
    Serial.println(buildStateJson());
    return;
  }

  // CSV form: "10,-20,30,0,15,0" -> joint_1..joint_6 in order
  int startPos = 0;
  int jointIdx = 0;
  while (startPos < line.length() && jointIdx < NUM_JOINTS) {
    int commaIdx = line.indexOf(',', startPos);
    String token = (commaIdx == -1) ? line.substring(startPos) : line.substring(startPos, commaIdx);
    setJointDeg(jointIdx, token.toFloat());
    jointIdx++;
    if (commaIdx == -1) break;
    startPos = commaIdx + 1;
  }
  Serial.println(buildStateJson());
}

void pollSerialInput() {
  static String buffer = "";
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    // Accept \n, \r, or \r\n as a line ending — terminals vary in which
    // they send on Enter, and handleSerialLine() already no-ops on an
    // empty buffer, so a \r\n pair can't double-trigger a command.
    if (c == '\n' || c == '\r') {
      handleSerialLine(buffer);
      buffer = "";
    } else {
      buffer += c;
    }
  }
}

void setup() {
  Serial.begin(115200);

  for (int i = 0; i < NUM_JOINTS; i++) {
    ledcAttach(SERVO_PINS[i], PWM_FREQ_HZ, PWM_RES_BITS); // pin-based API (core v3.x)
    setJointDeg(i, 0);
  }

  Serial.println();
  Serial.println("Serial API ready now (no Wi-Fi needed). Try typing, then press Enter:");
  Serial.println("  joint_1:45");
  Serial.println("  10,-20,30,0,15,0");
  Serial.println("  state");

  // Wi-Fi connects in the background — loop() starts immediately, so the
  // Serial API (and servo motion) never waits on it. Connecting in a
  // blocking while-loop here would stall loop() (and therefore
  // pollSerialInput()) indefinitely if Wi-Fi is slow or never connects.
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi in background");
}

void loop() {
  pollSerialInput();

  if (!wifiConnected) {
    if (WiFi.status() == WL_CONNECTED) {
      wifiConnected = true;
      Serial.println();
      Serial.print("Wi-Fi connected. IP address: ");
      Serial.println(WiFi.localIP());
    } else {
      static unsigned long lastDot = 0;
      if (millis() - lastDot > 300) {
        Serial.print(".");
        lastDot = millis();
      }
    }
  }

  if (wifiConnected && !serverStarted) {
    server.on("/", handleRoot);
    server.on("/move", handleMove);
    server.on("/state", handleState);
    server.begin();
    serverStarted = true;
    Serial.println("HTTP server started on port 80");
  }

  if (serverStarted) {
    server.handleClient();
  }
}
