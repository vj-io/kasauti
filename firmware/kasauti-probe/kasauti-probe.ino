// Kasauti eddy-current probe, firmware v0.1 (prototype; never flashed: written without hardware).
// Board: ESP32 DevKit (Arduino core 3.x, Bluedroid "BLE" library that ships with the core).
// Sensor: TI LDC1614 over I2C, two channels in autoscan:
//   CH0 "surface": small coil + small capacitor, ~7 MHz  (skin depth in karat gold ~0.05 mm)
//   CH1 "depth":   larger coil + large capacitor, ~250 kHz (skin depth ~0.3 mm)
// Output index = conductivity relative to the copper coupon (~%IACS/100), by piecewise-linear
// interpolation of the frequency shift through the start-up coupons: air 0, brass BRASS_INDEX,
// copper 1.0. Ferromagnetic = the depth channel's frequency drops below air.
// BLE contract: src/lib/probe/ble.ts. Wiring, coils, calibration, kill test: ../README.md.
#include <Wire.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// ---- Calibration knobs (tune on the bench; see README "Calibration") ----
static const float BRASS_INDEX = 0.28f;     // conductivity of YOUR brass coupon / copper (~0.26-0.28 for 70/30 brass)
static const float PRESENT_REL = 0.002f;    // surface shift (fraction of f_air) that means "something on the tip"
static const float STABLE_REL = 0.0002f;    // max spread between consecutive averages for a "stable" coupon
static const float FERRO_REL = -0.0005f;    // depth shift below this fraction of f_air => ferromagnetic
static const uint16_t DRIVE_CURRENT = 0xA000; // IDRIVE[15:11]; tune so the tank swings 1.2-1.8 V (datasheet 9.4.x)
static const float F_REF = 40e6f;           // LDC1614 reference clock (external 40 MHz oscillator)

// ---- Pins and addresses ----
static const int PIN_SDA = 21, PIN_SCL = 22, PIN_LED = 2;
static const uint8_t LDC_ADDR = 0x2A;  // ADDR pin low; 0x2B if high

// ---- BLE UUIDs (must match src/lib/probe/ble.ts) ----
#define SERVICE_UUID "6f1a0001-4b61-7361-7574-692d70726f62"
#define READING_UUID "6f1a0002-4b61-7361-7574-692d70726f62"
#define COMMAND_UUID "6f1a0003-4b61-7361-7574-692d70726f62"

// ---- LDC1614 registers (datasheet SNOSCY9) ----
enum : uint8_t {
  REG_DATA0_MSB = 0x00, REG_RCOUNT0 = 0x08, REG_SETTLECOUNT0 = 0x10, REG_CLOCK_DIVIDERS0 = 0x14,
  REG_STATUS = 0x18, REG_ERROR_CONFIG = 0x19, REG_CONFIG = 0x1A, REG_MUX_CONFIG = 0x1B,
  REG_RESET_DEV = 0x1C, REG_DRIVE_CURRENT0 = 0x1E, REG_MANUFACTURER_ID = 0x7E, REG_DEVICE_ID = 0x7F,
};

// Types first: the Arduino builder inserts function prototypes above the first function.
struct Frame { float f0, f1; bool ok; };  // averaged sensor frequencies (Hz), CH0 and CH1
struct Cal { float air0, air1, brass0, brass1, cu0, cu1; };  // air frequencies; coupon shifts from air
enum CalState { CAL_AIR, CAL_WAIT_BRASS, CAL_REMOVE_BRASS, CAL_WAIT_CU, CAL_DONE, CAL_FAILED };

static void ldcWrite(uint8_t reg, uint16_t v) {
  Wire.beginTransmission(LDC_ADDR);
  Wire.write(reg);
  Wire.write(v >> 8);
  Wire.write(v & 0xFF);
  Wire.endTransmission();
}

static uint16_t ldcRead(uint8_t reg) {
  Wire.beginTransmission(LDC_ADDR);
  Wire.write(reg);
  Wire.endTransmission(false);
  Wire.requestFrom(LDC_ADDR, (uint8_t)2);
  uint16_t v = (uint16_t)Wire.read() << 8;
  return v | (uint16_t)Wire.read();
}

// Sensor frequency in Hz for channel ch, or -1 on a conversion error (flags in MSB[15:12]).
static float ldcFreq(uint8_t ch) {
  uint16_t msb = ldcRead(REG_DATA0_MSB + 2 * ch);  // read MSB first, then LSB (datasheet)
  uint16_t lsb = ldcRead(REG_DATA0_MSB + 2 * ch + 1);
  if (msb & 0xF000) return -1.0f;
  uint32_t data = ((uint32_t)(msb & 0x0FFF) << 16) | lsb;
  return F_REF * (float)data / 268435456.0f;  // FIN_DIVIDER = 1: f = fREF * DATA / 2^28
}

static bool ldcInit() {
  if (ldcRead(REG_MANUFACTURER_ID) != 0x5449 || ldcRead(REG_DEVICE_ID) != 0x3055) return false;
  ldcWrite(REG_RESET_DEV, 0x8000);
  delay(10);
  for (uint8_t ch = 0; ch < 2; ch++) {
    ldcWrite(REG_RCOUNT0 + ch, 0x2000);          // 8192 x 16 / 40 MHz = 3.3 ms per conversion
    ldcWrite(REG_SETTLECOUNT0 + ch, 0x0200);     // >= Q * fREF / (16 * fSENSOR) for the 250 kHz tank
    ldcWrite(REG_CLOCK_DIVIDERS0 + ch, 0x1001);  // FIN_DIVIDER 1, FREF_DIVIDER 1 (fSENSOR < 8.75 MHz)
    ldcWrite(REG_DRIVE_CURRENT0 + ch, DRIVE_CURRENT);
  }
  ldcWrite(REG_ERROR_CONFIG, 0x0000);
  ldcWrite(REG_MUX_CONFIG, 0x820D);  // autoscan CH0+CH1, deglitch 10 MHz (above the 7 MHz tank)
  ldcWrite(REG_CONFIG, 0x1601);      // active, RP override, auto-amplitude off, external CLKIN; starts conversions
  return true;
}

// ---- Sampling: average N conversions per channel into one frame ----
static const int AVG = 8;

static Frame sampleFrame() {
  double s0 = 0, s1 = 0;
  int n = 0;
  for (int i = 0; i < AVG; i++) {
    delay(8);  // two channels x ~3.5 ms per autoscan cycle
    float a = ldcFreq(0), b = ldcFreq(1);
    if (a > 0 && b > 0) { s0 += a; s1 += b; n++; }
  }
  if (n < AVG / 2) return {0, 0, false};
  return {(float)(s0 / n), (float)(s1 / n), true};
}

// ---- Calibration state ----
static Cal cal;
static CalState state = CAL_AIR;
static uint32_t stateSince = 0, calibratedAt = 0;
static Frame lastFrame = {0, 0, false};
static int stableCount = 0;
static volatile bool calRequested = false;

// Frequency shift to index: piecewise linear through (0,0), (brass, BRASS_INDEX), (copper, 1.0),
// extended linearly beyond copper. Negative shift (ferromagnetic or lift-off) clamps to 0.
static float toIndex(float shift, float brass, float cu) {
  if (shift <= 0) return 0;
  if (shift <= brass) return BRASS_INDEX * shift / brass;
  return BRASS_INDEX + (1.0f - BRASS_INDEX) * (shift - brass) / (cu - brass);
}

// ---- BLE ----
static BLECharacteristic *readingChar = nullptr;
static bool connected = false;

static void send(const char *json) {
  Serial.println(json);
  if (!readingChar) return;
  readingChar->setValue((uint8_t *)json, strlen(json));  // also served to long reads
  if (connected) readingChar->notify();
}

static void sendCal(const char *status, const char *why = nullptr) {
  char buf[96];
  if (why) snprintf(buf, sizeof buf, "{\"cal\":\"%s\",\"why\":\"%s\"}", status, why);
  else snprintf(buf, sizeof buf, "{\"cal\":\"%s\"}", status);
  send(buf);
}

class ServerCB : public BLEServerCallbacks {
  void onConnect(BLEServer *) override { connected = true; }
  void onDisconnect(BLEServer *) override { connected = false; BLEDevice::startAdvertising(); }
};

class CommandCB : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    String v = String(c->getValue().c_str());  // String in core 3.x, std::string in 2.x: c_str() works for both
    v.trim();
    if (v == "cal") calRequested = true;
  }
};

static void bleInit() {
  BLEDevice::init("Kasauti-Probe");
  BLEDevice::setMTU(185);  // accepted if the phone asks; older Android stays at 23 and uses long reads
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new ServerCB());
  BLEService *svc = server->createService(SERVICE_UUID);
  readingChar = svc->createCharacteristic(READING_UUID, BLECharacteristic::PROPERTY_NOTIFY | BLECharacteristic::PROPERTY_READ);
  readingChar->addDescriptor(new BLE2902());
  BLECharacteristic *cmd = svc->createCharacteristic(COMMAND_UUID, BLECharacteristic::PROPERTY_WRITE);
  cmd->setCallbacks(new CommandCB());
  svc->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
}

static void enter(CalState s) {
  state = s;
  stateSince = millis();
  stableCount = 0;
  if (s == CAL_AIR) sendCal("air");
  if (s == CAL_WAIT_BRASS) sendCal("place_brass");
  if (s == CAL_REMOVE_BRASS) sendCal("remove");
  if (s == CAL_WAIT_CU) sendCal("place_cu");
}

static void fail(const char *why) {
  sendCal("fail", why);
  state = CAL_FAILED;
}

// A coupon is accepted after 5 consecutive frames on the tip that agree within STABLE_REL.
static bool stableOnTip(const Frame &f) {
  bool present = f.f0 - cal.air0 > PRESENT_REL * cal.air0;
  bool steady = lastFrame.ok && fabsf(f.f0 - lastFrame.f0) < STABLE_REL * cal.air0;
  stableCount = (present && steady) ? stableCount + 1 : 0;
  return stableCount >= 5;
}

static void calibrateStep(const Frame &f) {
  if (millis() - stateSince > 60000 && state != CAL_AIR) return fail("timeout: place the coupon on the tip");
  switch (state) {
    case CAL_AIR:  // nothing near the coil at power-on or after "cal"
      stableCount = (lastFrame.ok && fabsf(f.f0 - lastFrame.f0) < STABLE_REL * f.f0) ? stableCount + 1 : 0;
      if (stableCount >= 5) {
        cal.air0 = f.f0;
        cal.air1 = f.f1;
        enter(CAL_WAIT_BRASS);
      } else if (millis() - stateSince > 10000) fail("air reading unstable: keep metal away from the tip");
      break;
    case CAL_WAIT_BRASS:
      if (stableOnTip(f)) { cal.brass0 = f.f0 - cal.air0; cal.brass1 = f.f1 - cal.air1; enter(CAL_REMOVE_BRASS); }
      break;
    case CAL_REMOVE_BRASS:
      if (f.f0 - cal.air0 < 0.25f * cal.brass0) enter(CAL_WAIT_CU);
      break;
    case CAL_WAIT_CU:
      if (stableOnTip(f)) {
        cal.cu0 = f.f0 - cal.air0;
        cal.cu1 = f.f1 - cal.air1;
        if (cal.cu0 < 1.2f * cal.brass0 || cal.cu1 < 1.2f * cal.brass1) return fail("copper does not read above brass: coupons swapped?");
        calibratedAt = millis();
        state = CAL_DONE;
        sendCal("ok");
      }
      break;
    default:
      break;
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED, OUTPUT);
  Wire.begin(PIN_SDA, PIN_SCL, 400000);
  bleInit();
  if (!ldcInit()) {
    Serial.println("{\"cal\":\"fail\",\"why\":\"LDC1614 not found on I2C\"}");
    state = CAL_FAILED;
    return;
  }
  delay(50);
  enter(CAL_AIR);
}

void loop() {
  if (calRequested) {
    calRequested = false;
    enter(CAL_AIR);
  }
  Frame f = sampleFrame();
  if (!f.ok) {
    delay(50);
    return;
  }
  if (state == CAL_DONE) {
    float d0 = f.f0 - cal.air0, d1 = f.f1 - cal.air1;
    int ferro = d1 < FERRO_REL * cal.air1 ? 1 : 0;
    char buf[96];
    snprintf(buf, sizeof buf, "{\"s\":%.3f,\"d\":%.3f,\"f\":%d,\"t\":%lu,\"c\":%lu}",
             toIndex(d0, cal.brass0, cal.cu0), toIndex(d1, cal.brass1, cal.cu1), ferro,
             (unsigned long)millis(), (unsigned long)calibratedAt);
    send(buf);
    digitalWrite(PIN_LED, HIGH);
    delay(120);  // ~5 readings per second with the ~70 ms sampling above
  } else if (state != CAL_FAILED) {
    calibrateStep(f);
    digitalWrite(PIN_LED, (millis() / 250) % 2);  // blink while calibrating
  } else {
    digitalWrite(PIN_LED, LOW);
    delay(200);
  }
  lastFrame = f;
}
