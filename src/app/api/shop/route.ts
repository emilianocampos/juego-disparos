import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import {
  getOrInitPlayerWallet,
  savePlayerWallet,
} from '@/lib/game/walletServer';
import { SHOP_ITEM_MAP } from '@/game/shop/shopCatalog';

export async function GET() {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const wallet = await getOrInitPlayerWallet(user.id);
    return NextResponse.json({ wallet });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error cargando billetera' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: 'buy' | 'equip';
      itemId?: string;
    };

    const item = body.itemId ? SHOP_ITEM_MAP[body.itemId] : undefined;
    if (!item) {
      return NextResponse.json({ error: 'Ítem no encontrado' }, { status: 404 });
    }

    const wallet = await getOrInitPlayerWallet(user.id);
    const isHat = item.category === 'hat';

    if (body.action === 'buy') {
      const alreadyOwned = isHat
        ? wallet.ownedHats.includes(item.id)
        : wallet.ownedSkins.includes(item.id);

      if (alreadyOwned) {
        return NextResponse.json({ wallet, alreadyOwned: true });
      }

      if (wallet.coins < item.price) {
        return NextResponse.json(
          {
            error: `Te faltan ${item.price - wallet.coins} monedas para comprar ${item.name}.`,
          },
          { status: 400 }
        );
      }

      const updated = await savePlayerWallet(user.id, {
        ...wallet,
        coins: wallet.coins - item.price,
        ownedSkins: isHat ? wallet.ownedSkins : [...wallet.ownedSkins, item.id],
        ownedHats: isHat ? [...wallet.ownedHats, item.id] : wallet.ownedHats,
        equippedSkin: isHat ? wallet.equippedSkin : item.id,
        equippedHat: isHat ? item.id : wallet.equippedHat,
      });

      return NextResponse.json({ ok: true, wallet: updated });
    }

    if (body.action === 'equip') {
      const owned = isHat
        ? wallet.ownedHats.includes(item.id)
        : wallet.ownedSkins.includes(item.id);

      if (!owned) {
        return NextResponse.json(
          { error: 'Primero tenés que comprar este artículo.' },
          { status: 400 }
        );
      }

      const updated = await savePlayerWallet(user.id, {
        ...wallet,
        equippedSkin: isHat ? wallet.equippedSkin : item.id,
        equippedHat: isHat ? item.id : wallet.equippedHat,
      });

      return NextResponse.json({ ok: true, wallet: updated });
    }

    return NextResponse.json({ error: 'Acción inválida' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error en la tienda' },
      { status: 500 }
    );
  }
}
