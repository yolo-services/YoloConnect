import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

interface NetIf {
  name: string;
  address: string;
}

function App(): React.JSX.Element {
  const [interfaces, setInterfaces] = useState<NetIf[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [info, setInfo] = useState('Wybierz interfejs sieciowy');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    (async () => {
      const ifs = await window.yolo.getInterfaces();
      setInterfaces(ifs);

      const saved = await window.yolo.getSavedInterface();
      if (saved) {
        setSelected(saved);
        const data = await window.yolo.selectInterface(saved);
        if (data?.url) {
          await QRCode.toCanvas(canvasRef.current, data.url);
          setInfo(`Połącz się z: ${data.url}`);
        }
      }
    })();
  }, []);

  const handleSelect = async (): Promise<void> => {
    if (!selected) return;
    const data = await window.yolo.selectInterface(selected);
    if (!data?.url) {
      setInfo('Nie udało się uruchomić serwera');
      return;
    }

    await QRCode.toCanvas(canvasRef.current, data.url);
    setInfo(`Połącz się z: ${data.url}`);
  };

  return (
    <div style={{ textAlign: 'center', marginTop: '2rem' }}>
      <h2>YoloConnect PC Server</h2>

      <select
        title="Select interface"
        onChange={(e) => setSelected(e.target.value)}
        value={selected ?? ''}
        style={{ marginBottom: '1rem', padding: '0.5rem' }}
      >
        <option value="">-- wybierz interfejs --</option>
        {interfaces.map((i) => (
          <option key={i.address} value={i.address}>
            {i.name} ({i.address})
          </option>
        ))}
      </select>

      <br />
      <button onClick={handleSelect} disabled={!selected} style={{ marginBottom: '1rem' }}>
        Uruchom serwer
      </button>
      <br />
      <canvas ref={canvasRef}></canvas>
      <p>{info}</p>
    </div>
  );
}

export default App;
