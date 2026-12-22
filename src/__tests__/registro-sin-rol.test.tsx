import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

// 22/12: el registro pedía elegir un rol de una lista que el servidor no publica.
// Llegaba vacía, el campo era obligatorio y no se podía crear ninguna cuenta.
const register = vi.fn().mockResolvedValue({ email: "ana@example.com" });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ register, login: vi.fn(), loginWithGoogle: vi.fn() }) }));

import AuthForm from "@/components/AuthForm";

afterEach(cleanup);

it("crea la cuenta con correo y contraseña, sin preguntar el rol", async () => {
  const { container } = render(<AuthForm mode="register" />);
  expect(screen.queryByText("Rol")).toBeNull();
  fireEvent.change(container.querySelector('input[type="email"]')!, { target: { value: "ana@example.com" } });
  for (const x of container.querySelectorAll('input[type="password"]')) fireEvent.change(x, { target: { value: "clave-larga-1" } });
  const terminos = screen.getByRole("checkbox");
  fireEvent.click(terminos);
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(register).toHaveBeenCalledWith("ana@example.com", "clave-larga-1", undefined, true));
});
