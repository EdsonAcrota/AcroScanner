import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import App from "./App";

describe("AcroScanner", () => {
  it("muestra la portada con la marca y la llamada a escanear", () => {
    render(<App />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /Escanea/i,
    );
    expect(
      screen.getByRole("button", { name: /Escanear documento/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /tres pasos/i }),
    ).toBeInTheDocument();
  });

  it("abre el escáner y permite volver al inicio", () => {
    render(<App />);

    fireEvent.click(
      screen.getByRole("button", { name: /Escanear documento/i }),
    );

    expect(
      screen.getByRole("heading", { name: "Nueva captura" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Arrastra una imagen aquí")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Volver al inicio" }),
    );

    expect(
      screen.getByRole("button", { name: /Escanear documento/i }),
    ).toBeInTheDocument();
  });
});
