import Discount from '../models/Discount.js';

export const getDiscounts = async (req, res) => {
    try {
        let query = {};
        if (req.user.role !== 'admin') {
            query.hotelOwner = req.user._id;
        }
        const discounts = await Discount.find(query);
        res.json({ success: true, discounts });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const createDiscount = async (req, res) => {
    try {
        const { code, percentage, quantity, startDate, endDate, minOrder } = req.body;
        const discount = new Discount({
            code: code.toUpperCase(),
            percentage,
            quantity,
            startDate,
            endDate,
            minOrder,
            hotelOwner: req.user._id === 'admin' ? null : req.user._id
        });
        await discount.save();
        res.status(201).json({ success: true, discount });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const deleteDiscount = async (req, res) => {
    try {
        const { id } = req.params;
        const discount = await Discount.findById(id);
        if (!discount || discount.hotelOwner.toString() !== req.user._id.toString()) {
            return res.status(404).json({ success: false, message: 'Discount not found' });
        }
        await Discount.findByIdAndDelete(id);
        res.json({ success: true, message: 'Discount deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const validateDiscount = async (req, res) => {
    try {
        const { code, totalAmount, checkInDate, checkOutDate, roomId, hotelId } = req.body;
        if (!code) return res.json({ success: false, message: 'Missing discount code' });
        const discount = await Discount.findOne({ code: code.toUpperCase(), isActive: true });
        if (!discount) {
            return res.json({ success: false, message: 'Invalid discount code' });
        }

        // If roomId or hotelId provided, ensure discount belongs to the same host
        if (roomId || hotelId) {
            // lazy-load hotel owner
            let hotelOwnerId = null;
            if (hotelId) {
                const Hotel = (await import('../models/Hotel.js')).default;
                const h = await Hotel.findById(hotelId).select('owner');
                hotelOwnerId = h ? String(h.owner) : null;
            } else if (roomId) {
                const Room = (await import('../models/Room.js')).default;
                const r = await Room.findById(roomId).select('hotel');
                if (r && r.hotel) {
                    const Hotel = (await import('../models/Hotel.js')).default;
                    const h = await Hotel.findById(r.hotel).select('owner');
                    hotelOwnerId = h ? String(h.owner) : null;
                }
            }

            if (!hotelOwnerId) {
                return res.json({ success: false, message: 'Unable to determine hotel owner for this room/hotel' });
            }

            if (String(discount.hotelOwner) !== String(hotelOwnerId)) {
                return res.json({ success: false, message: 'Discount not valid for this hotel' });
            }
        }

        // If discount has explicit start/end dates, allow if booking dates overlap discount period
        if (discount.startDate && discount.endDate) {
            if (!checkInDate || !checkOutDate) {
                return res.json({ success: false, message: 'Please provide booking dates to validate this discount' });
            }
            const dStart = new Date(discount.startDate).setHours(0, 0, 0, 0);
            const dEnd = new Date(discount.endDate).setHours(0, 0, 0, 0);
            const bStart = new Date(checkInDate).setHours(0, 0, 0, 0);
            const bEnd = new Date(checkOutDate).setHours(0, 0, 0, 0);

            // overlap if booking start <= discount end AND booking end >= discount start
            const overlap = (bStart <= dEnd) && (bEnd >= dStart);
            if (!overlap) {
                return res.json({ success: false, message: 'Booking dates do not overlap discount valid dates' });
            }
        } else {
            // If discount has only a start or only end, do basic range check against now
            const now = new Date();
            if (discount.startDate && now < discount.startDate) {
                return res.json({ success: false, message: 'Discount not yet active' });
            }
            if (discount.endDate && now > discount.endDate) {
                return res.json({ success: false, message: 'Discount expired' });
            }
        }

        if (discount.quantity && discount.quantity <= 0) {
            return res.json({ success: false, message: 'Discount limit reached' });
        }

        if (discount.minOrder && typeof totalAmount !== 'undefined' && totalAmount < discount.minOrder) {
            return res.json({ success: false, message: 'Minimum order not met' });
        }

        res.json({ success: true, discount });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const updateDiscount = async (req, res) => {
    try {
        const { id } = req.params;
        const { code, percentage, quantity, startDate, endDate, minOrder } = req.body;

        const discount = await Discount.findById(id);
        if (!discount || discount.hotelOwner.toString() !== req.user._id.toString()) {
            return res.status(404).json({ success: false, message: 'Discount not found' });
        }

        discount.code = code.toUpperCase();
        discount.percentage = percentage;
        discount.quantity = quantity;
        discount.startDate = startDate;
        discount.endDate = endDate;
        discount.minOrder = minOrder;

        await discount.save();
        res.json({ success: true, discount });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const useDiscount = async (req, res) => {
    try {
        const { code } = req.body;
        const discount = await Discount.findOneAndUpdate(
            { code: code.toUpperCase(), quantity: { $gt: 0 } },
            { $inc: { quantity: -1 } },
            { new: true }
        );
        if (!discount) {
            return res.status(404).json({ success: false, message: 'Discount not found or limit reached' });
        }
        res.json({ success: true, message: 'Discount used' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const toggleDiscountStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const discount = await Discount.findById(id);
        if (!discount || (req.user.role !== 'admin' && discount.hotelOwner.toString() !== req.user._id.toString())) {
            return res.status(404).json({ success: false, message: 'Discount not found' });
        }
        discount.isActive = !discount.isActive;
        await discount.save();
        res.json({ success: true, discount });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
