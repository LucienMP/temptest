'use strict';

let theServer = null;

const NUS_SERVICE_UUID        = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_RX_CHARACTERISTIC   = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_TX_CHARACTERISTIC   = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

//const NUS_SERVICE_UUID        = '9ecadc24-0ee5-a9e0-93f3-a3b50100406e';
//const NUS_RX_CHARACTERISTIC   = '9ecadc24-0ee5-a9e0-93f3-a3b50200406e';
//const NUS_TX_CHARACTERISTIC   = '9ecadc24-0ee5-a9e0-93f3-a3b50300406e';

let deviceInfoServiceUudi = NUS_SERVICE_UUID;

function onConnected() {
    document.querySelector('#progressbar').classList.add('hidden');
    document.querySelector('.connect-button').removeAttribute("disabled");
    displayOutput("BLE connected");
    dialog.close();    
}

function onDisconnected() {
    displayOutput("BLE disconnected");
    // document.querySelector('.connect-button').classList.remove('hidden');
    // document.querySelector('form').classList.remove('hidden');
}

function displayOutput(value) {
    // Log it
    console.log(value);

    // Display it
    const outputElement = document.getElementById('outputText');
    outputElement.textContent += value + '\n';
}


function connect() {

    document.querySelector('.connect-button').setAttribute("disabled","");
    document.querySelector('#progressbar').classList.remove('hidden');

    // Validate services UUID entered by user first, and convert to lower case
    // 0000180a-0000-1000-8000-00805f9b34fb,
    let optionalServices = document.querySelector('#optionalServices').value
    .split(/, ?/)
    .map(s => s.startsWith('0x') ? parseInt(s) : s)
    .map(s => s.trim().toLowerCase());
    
    displayOutput('Requesting Bluetooth Device with services: ' + optionalServices);

//    .filter(s => s && BluetoothUUID.getService);

    navigator.bluetooth.requestDevice(
    {
        acceptAllDevices: true, 
        optionalServices: optionalServices
    })
    .then(device => {
        displayOutput('> Found ' + device.name);
        displayOutput('Connecting to GATT Server...');
        device.addEventListener('gattserverdisconnected', onDisconnected)
        return device.gatt.connect();
    })
    .then(server => {
        theServer = server;
        displayOutput('Gatt connected');
        onConnected();

        displayOutput('Getting Services...');
        return server.getPrimaryServices();
    })
    .then(services => {
        displayOutput('Getting Characteristics...');
        let queue = Promise.resolve();
        services.forEach(service => {
          queue = queue.then(_ => service.getCharacteristics().then(characteristics => {
            displayOutput('> Service: ' + service.uuid);
            characteristics.forEach(characteristic => {
                displayOutput('>> Characteristic: ' + characteristic.uuid + ' ' +
                  getSupportedProperties(characteristic));
            });
          }));
        });

        // Start listening to notifications from NUS TX Characteristic
        services[0].getCharacteristic(NUS_TX_CHARACTERISTIC).then(characteristic => {
            displayOutput('Setting up NUS TX notifications');

            characteristic.startNotifications().then(_ => {
                displayOutput('Notifications started');
                characteristic.addEventListener('characteristicvaluechanged', event => {
                    const value = new TextDecoder().decode(event.target.value);
                    displayOutput('Received: ' + value);
                });
            });
        });

        // Get NUS RX Characteristic to send data to ESP32
        services[0].getCharacteristic(NUS_RX_CHARACTERISTIC).then(characteristic => {
            // Now you can use this characteristic to send data to the ESP32
            // For example, you can create a function to send data
            displayOutput('Setting up NUS RX characteristic');

            window.sendToESP32 = function(text) {
                const data = new TextEncoder().encode(text);
                characteristic.writeValue(data).then(_ => {
                    displayOutput('Sent: ' + text);
                });
            };
        });

        return queue;
    })
    .catch(error => {
        displayOutput('Argh! ' + error);
        document.querySelector('#progressbar').classList.add('hidden');
        document.querySelector('.connect-button').removeAttribute("disabled");
        var notification = document.querySelector('.mdl-js-snackbar');
        notification.MaterialSnackbar.showSnackbar(
            {
                message: 'Error while connecting to BLE, please try again.'
            }
        );
    });
}

function getSupportedProperties(characteristic) {
    let supportedProperties = [];
    for (const p in characteristic.properties) {
      if (characteristic.properties[p] === true) {
        supportedProperties.push(p.toUpperCase());
      }
    }
    return '[' + supportedProperties.join(', ') + ']';
}



//const NUS_SERVICE_UUID        = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
//const NUS_RX_CHARACTERISTIC   = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
//const NUS_TX_CHARACTERISTIC   = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';


let txCharacteristic;
let rxCharacteristic;

async function _connectNUS() {
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ services: [NUS_SERVICE_UUID] }],
    optionalServices: [NUS_SERVICE_UUID]
  });

  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(NUS_SERVICE_UUID);

  // TX: Notifications from ESP32
  txCharacteristic = await service.getCharacteristic(NUS_TX_CHARACTERISTIC);
  await txCharacteristic.startNotifications();
  txCharacteristic.addEventListener('characteristicvaluechanged', event => {
    const value = new TextDecoder().decode(event.target.value);
    displayOutput('Received:', value);
  });

  // RX: Write to ESP32
  rxCharacteristic = await service.getCharacteristic(NUS_RX_CHARACTERISTIC);
  displayOutput('Connected to NUS!');
}

function _sendToESP32(text) {
  if (!rxCharacteristic) return;
  const data = new TextEncoder().encode(text);
  rxCharacteristic.writeValue(data);
}
