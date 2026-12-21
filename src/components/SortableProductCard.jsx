import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import Button from './Button';
import { Eye, EyeOff, GripVertical, Pencil, Trash2, Image as ImageIcon } from 'lucide-react';
import { resolveProductImage } from '../utils/productImages';
import { isOutOfStock } from '../utils/productAvailability';

const SortableProductCard = ({ product, handleOpenModal, handleDelete, handleToggleActive }) => {
    const hidden = product.is_active === false;
    const outOfStock = !hidden && isOutOfStock(product);
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
    } = useSortable({ id: product.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        touchAction: 'auto',
    };

    const resolvedImg = resolveProductImage(product);

    return (
        <div ref={setNodeRef} style={style} className="product-card-sortable">
            <div style={{ padding: '1.5rem', background: 'var(--bg-dark-secondary)', border: '1px solid var(--border-dark)', borderRadius: 'var(--radius-md)', position: 'relative', display: 'flex', flexDirection: 'column', gap: '1rem', height: '100%' }}>
                <button
                    type="button"
                    aria-label={`Reordenar ${product.name}`}
                    {...attributes}
                    {...listeners}
                    style={{ position: 'absolute', top: '10px', right: '10px', zIndex: 2, width: '32px', height: '32px', display: 'grid', placeItems: 'center', cursor: 'grab', touchAction: 'none', color: 'rgba(255,255,255,0.56)', background: 'rgba(7,16,24,0.76)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px' }}
                    title="Arraste para reordenar"
                >
                    <GripVertical size={17} />
                </button>

                {hidden && <span style={{ position: 'absolute', top: '10px', left: '10px', zIndex: 2, padding: '6px 10px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 700, color: '#ffffff', background: 'rgba(7,16,24,0.92)', border: '1px solid rgba(255,255,255,0.28)' }}>Fora do site</span>}
                {outOfStock && <span style={{ position: 'absolute', top: '10px', left: '10px', zIndex: 2, padding: '6px 10px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 700, color: '#fde68a', background: 'rgba(7,16,24,0.92)', border: '1px solid rgba(253,230,138,0.4)' }}>Esgotado</span>}

                {/* Image */}
                <div style={{ height: '190px', background: '#ffffff', borderRadius: 'var(--radius-sm)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px', pointerEvents: 'none', opacity: hidden ? 0.55 : 1 }}>
                    {resolvedImg ? (
                        <img src={resolvedImg} alt={product.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    ) : (
                        <ImageIcon size={40} opacity={0.3} />
                    )}
                </div>

                {/* Info */}
                <div style={{ flex: 1 }}>
                    <h3 style={{ fontSize: '1.15rem', fontWeight: 'bold', marginBottom: '0.5rem', userSelect: 'none', color: 'var(--text-white)' }}>{product.name}</h3>
                    <p style={{ fontSize: '0.9rem', color: 'var(--text-light)', marginBottom: '0.5rem', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', userSelect: 'none' }}>
                        {product.description}
                    </p>
                    {(product.options?.sizes?.length > 0 || product.options?.flavors?.length > 0 || product.options?.natural) && (
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-light)', marginBottom: '0.35rem', userSelect: 'none' }}>
                            {[
                                product.options?.sizes?.length ? `${product.options.sizes.filter(size => Number(size.price) > 0).length}/${product.options.sizes.length} quantidades com preço` : null,
                                (product.options?.flavors?.length || 0) + (product.options?.natural ? 1 : 0) ? `${(product.options?.flavors?.length || 0) + (product.options?.natural ? 1 : 0)} sabores` : null,
                            ].filter(Boolean).join(' · ')}
                        </p>
                    )}
                    {Number(product.price) > 0 ? (
                        <p style={{ fontWeight: 'bold', fontSize: '1.1rem', userSelect: 'none', color: 'var(--primary)' }}>
                            {product.options?.sizes?.filter(size => Number(size.price) > 0).length > 1 ? 'A partir de ' : ''}R$ {parseFloat(product.price).toFixed(2).replace('.', ',')}
                        </p>
                    ) : (
                        <p style={{ fontSize: '0.9rem', color: 'var(--text-light)', fontStyle: 'italic', userSelect: 'none' }}>
                            Sem Preço
                        </p>
                    )}
                </div>

                {/* Actions - Stop propagation for buttons so they are clickable, not draggable */}
                <div style={{ display: 'flex', gap: '0.75rem', marginTop: 'auto' }}>
                    <Button variant="outline" style={{ flex: 1, justifyContent: 'center', padding: '10px', borderRadius: 'var(--radius-sm)' }} onClick={(event) => { event.stopPropagation(); handleOpenModal(product); }}>
                        <Pencil size={18} /> Editar
                    </Button>
                    <button
                        onClick={(event) => { event.stopPropagation(); handleDelete(product.id); }}
                        style={{
                            background: 'rgba(239, 68, 68, 0.08)',
                            border: '1px solid rgba(239, 68, 68, 0.25)',
                            color: '#ef4444',
                            borderRadius: 'var(--radius-sm)',
                            width: '44px',
                            height: '44px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease'
                        }}
                    >
                        <Trash2 size={20} />
                    </button>
                </div>
                <button
                    type="button"
                    onClick={(event) => { event.stopPropagation(); handleToggleActive(product); }}
                    aria-label={`${hidden ? 'Colocar no site' : 'Tirar do site'}: ${product.name}`}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', minHeight: '44px', padding: '10px', cursor: 'pointer', borderRadius: 'var(--radius-sm)', fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-white)', background: hidden ? 'rgba(34,199,232,0.14)' : 'rgba(255,255,255,0.04)', border: `1px solid ${hidden ? 'var(--primary)' : 'rgba(255,255,255,0.14)'}` }}
                >
                    {hidden ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
                    {hidden ? 'Colocar no site' : 'Tirar do site'}
                </button>
            </div>
        </div>
    );
};

export default SortableProductCard;
